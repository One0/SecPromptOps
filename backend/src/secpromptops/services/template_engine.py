"""Safe, deterministic prompt template parser and renderer.

Security architecture note (ADR-002):
Why NOT use Jinja2 or Python ``str.format()``?
- Jinja2 enables expressions and can cause Server-Side Template Injection
  (SSTI) if misconfigured on untrusted templates.
- ``str.format()`` allows attribute traversal like ``{obj.__class__}``.

Instead, this module performs a single-pass regex substitution limited to
simple ``{{identifier}}`` names. It has zero I/O, zero code execution, and
cannot trigger second-order substitution (values containing ``{{other}}``
are never re-parsed).
"""

import re
from collections.abc import Mapping
from collections.abc import Set as AbstractSet
from dataclasses import dataclass

# Resource limits prevent accidental huge log pastes from exhausting memory.
MAX_TEMPLATE_LENGTH = 20_000
MAX_VARIABLE_VALUE_LENGTH = 50_000

# Strictly allow ASCII letters, digits, and underscores (1 to 64 chars).
# Expressions such as {{7*7}} or {{obj.attr}} do not match and stay literal.
_PLACEHOLDER_PATTERN = re.compile(r"\{\{\s*([a-zA-Z0-9_]{1,64})\s*\}\}")

# Targeted neutralization stops an attacker's pasted email/log from closing
# our <untrusted_input> wrapper tag early without corrupting normal code like `a < b`.
_CLOSING_TAG_PATTERN = re.compile(r"</\s*untrusted_input", flags=re.IGNORECASE)

# Small metadata placeholders read more naturally inline without XML delimiters.
DEFAULT_SAFE_INLINE_VARS: frozenset[str] = frozenset(
    {"language", "audience", "time_window"}
)


class TemplateValidationError(ValueError):
    """Raised when a prompt template or variable exceeds safety limits."""


@dataclass(frozen=True, slots=True)
class RenderResult:
    """Immutable result returned after rendering a prompt template."""

    rendered_text: str
    variables: list[str]
    missing_variables: list[str]


def _validate_template_size(template: str) -> None:
    if len(template) > MAX_TEMPLATE_LENGTH:
        raise TemplateValidationError(
            f"Template exceeds maximum length of {MAX_TEMPLATE_LENGTH} characters."
        )


def _neutralize_delimiter_breakout(value: str) -> str:
    """Prevent untrusted text from spoofing a closing ``</untrusted_input>`` tag."""
    return _CLOSING_TAG_PATTERN.sub("&lt;/untrusted_input", value)


def extract_variables(template: str) -> list[str]:
    """Return unique ``{{variable_name}}`` names in first-appearance order."""
    _validate_template_size(template)
    seen: dict[str, None] = {}
    for match in _PLACEHOLDER_PATTERN.finditer(template):
        # Dict preserves insertion order in Python 3.7+ and deduplicates in O(1).
        seen[match.group(1)] = None
    return list(seen.keys())


def render_template(
    template: str,
    values: Mapping[str, str],
    *,
    wrap_untrusted: bool = True,
    safe_inline_vars: AbstractSet[str] = DEFAULT_SAFE_INLINE_VARS,
) -> RenderResult:
    """Substitute ``{{variable_name}}`` placeholders using safe plain text.

    Args:
        template: Raw prompt template containing optional ``{{var}}`` markers.
        values: Mapping of variable names to user-provided string values.
        wrap_untrusted: When True, wraps non-inline values in
            ``<untrusted_input name="...">...</untrusted_input>`` tags to help
            downstream LLMs separate instructions from pasted data.
        safe_inline_vars: Variable names left unwrapped even when hygiene is on.

    Returns:
        A ``RenderResult`` containing the final text, all detected variable
        names, and any variables whose provided value was missing or blank.
    """
    _validate_template_size(template)

    for var_name, var_value in values.items():
        if len(var_value) > MAX_VARIABLE_VALUE_LENGTH:
            raise TemplateValidationError(
                f"Variable '{var_name}' exceeds maximum length of "
                f"{MAX_VARIABLE_VALUE_LENGTH} characters."
            )

    variables = extract_variables(template)
    missing: list[str] = []
    missing_seen: set[str] = set()

    def _replace(match: re.Match[str]) -> str:
        var_name = match.group(1)
        raw_value = values.get(var_name, "").strip()

        if not raw_value:
            if var_name not in missing_seen:
                missing.append(var_name)
                missing_seen.add(var_name)
            return f"{{{{{var_name}}}}}"

        if wrap_untrusted and var_name not in safe_inline_vars:
            safe_value = _neutralize_delimiter_breakout(raw_value)
            return f'<untrusted_input name="{var_name}">\n{safe_value}\n</untrusted_input>'

        return raw_value

    # Single-pass substitution ensures values containing {{other}} stay literal.
    rendered_text = _PLACEHOLDER_PATTERN.sub(_replace, template)

    return RenderResult(
        rendered_text=rendered_text,
        variables=variables,
        missing_variables=missing,
    )