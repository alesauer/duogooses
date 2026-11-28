from __future__ import annotations

from typing import Any

from flask import request


def parse_pagination(default_per_page: int = 20, max_per_page: int = 100) -> tuple[int, int]:
    try:
        page = max(1, int(request.args.get("page", "1")))
    except ValueError:
        page = 1
    try:
        per_page = int(request.args.get("per_page", str(default_per_page)))
    except ValueError:
        per_page = default_per_page
    per_page = max(1, min(max_per_page, per_page))
    return page, per_page


def paginated_payload(
    items: list[Any],
    total: int,
    page: int,
    per_page: int,
) -> dict[str, Any]:
    total_pages = max(1, (total + per_page - 1) // per_page) if total > 0 else 1
    return {
        "items": items,
        "pagination": {
            "page": page,
            "per_page": per_page,
            "total": total,
            "total_pages": total_pages,
            "has_next": page < total_pages,
            "has_prev": page > 1,
        },
    }
