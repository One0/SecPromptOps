"""Domain-level exceptions mapped cleanly to structured HTTP error responses.

Why separate domain exceptions from FastAPI's HTTPException?
Keeping business rules independent of HTTP makes services easier to reuse
from a future CLI, background job, or unit test without faking web requests.
"""


class DomainError(Exception):
    """Base error carrying a stable machine-readable code and HTTP status."""

    def __init__(self, code: str, message: str, status_code: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class NotFoundError(DomainError):
    """Raised when a requested resource ID does not exist."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(code=code, message=message, status_code=404)


class ConflictError(DomainError):
    """Raised when an action violates relational integrity or state rules."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(code=code, message=message, status_code=409)


class ValidationDomainError(DomainError):
    """Raised when domain-level input rules fail (HTTP 422)."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(code=code, message=message, status_code=422)
