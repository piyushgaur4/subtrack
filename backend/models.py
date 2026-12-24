from datetime import date
from typing import Literal
import re
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Credentials(Model):
    handle: str = Field(pattern=r"^[a-z0-9_-]{3,32}$")
    action: Literal["signin", "signup"]
    secret: str = Field(alias="pass", min_length=12, max_length=128, repr=False)


class Entry(Model):
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    name: str = Field(min_length=1, max_length=40)
    account: str = Field(min_length=1, max_length=40)
    price: float = Field(ge=0.01, le=999999999, allow_inf_nan=False)
    cycle: Literal["Monthly", "Yearly", "Every 28 days", "Custom"]
    interval: int | None = Field(default=None, ge=1, le=999)
    unit: Literal["days", "weeks", "months", "years"] | None = None
    icon: str | None = Field(default=None, max_length=120000)
    lookup: bool = False
    start: str = Field(pattern=r"^\d{4}-\d\d-\d\d$")

    @field_validator("start")
    @classmethod
    def calendar_date(cls, v):
        if not 1900 <= date.fromisoformat(v).year <= 2100:
            raise ValueError("Invalid year")
        return v

    @field_validator("name", "account")
    @classmethod
    def text(cls, v):
        if v != v.strip() or not v.isprintable():
            raise ValueError("Invalid label")
        return v

    @model_validator(mode="after")
    def validate_fields(self):
        if self.cycle == "Custom" or self.interval is not None or self.unit is not None:
            if not self.interval or not self.unit:
                raise ValueError("Missing frequency")
        if self.icon is not None:
            if self.icon.lower().startswith("data:"):
                if not re.fullmatch(
                    "data:image/(webp|png|jpeg);base64,[a-zA-Z0-9+/]+=*", self.icon
                ):
                    raise ValueError("Invalid image")
            elif (
                not 1 <= len(self.icon) <= 40
                or self.icon.strip() != self.icon
                or not self.icon.isprintable()
            ):
                raise ValueError("Invalid icon")
        return self


class Update(Model):
    version: int = Field(ge=1)
    items: list[Entry] = Field(max_length=500)

    @model_validator(mode="after")
    def unique(self):
        if len({item.id for item in self.items}) != len(self.items):
            raise ValueError("Duplicate entry")
        return self


class IconNames(Model):
    names: list[str] = Field(max_length=50)
