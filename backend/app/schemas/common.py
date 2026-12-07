from typing import TypeVar

from pydantic import BaseModel, ConfigDict

T = TypeVar("T")


class ApiModel(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, populate_by_name=True)


class Page[T](ApiModel):
    items: list[T]
    total: int
    page: int
    page_size: int


class Ok(ApiModel):
    ok: bool = True
    message: str = ""
