"""
Structured logging configuration.

Security notes:
- Never log secrets (tokens, passwords, OAuth codes).
- Use correlation IDs for traceability.
"""

from __future__ import annotations

import logging
import sys
from typing import Any

import structlog


def configure_logging() -> None:
    """
    Configure stdlib logging + structlog.

    Returns:
        None
    """

    logging.basicConfig(
        format="%(message)s",
        stream=sys.stdout,
        level=logging.INFO,
    )

    structlog.configure(
        processors=[
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.add_log_level,
            structlog.processors.StackInfoRenderer(),
            structlog.processors.format_exc_info,
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.INFO),
        cache_logger_on_first_use=True,
    )


def get_logger(**context: Any) -> structlog.BoundLogger:
    """
    Get a structlog logger with optional context.

    Args:
        **context: Key-value pairs to bind to the logger.

    Returns:
        structlog.BoundLogger: Logger instance.
    """

    return structlog.get_logger().bind(**context)

