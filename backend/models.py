import math
import re
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Credentials(Model):
    handle: str = Field(min_length=3, max_length=254)
    action: Literal["signin"]
    secret: str = Field(alias="pass", min_length=12, max_length=128, repr=False)

    @model_validator(mode="after")
    def identifier(self):
        if self.action == "signin" and "@" in self.handle:
            self.handle = self.handle.strip().lower()
        elif not re.fullmatch(r"[a-z0-9_-]{3,32}", self.handle):
            raise ValueError("Invalid username")
        return self


class WithIcon(Model):
    icon: str | None = Field(default=None, max_length=120000)

    @field_validator("icon")
    @classmethod
    def valid_icon(cls, icon):
        if icon is not None:
            if icon.lower().startswith("data:"):
                if not re.fullmatch(
                    "data:image/(webp|png|jpeg);base64,[a-zA-Z0-9+/]+=*", icon
                ):
                    raise ValueError("Invalid image")
            elif (
                not 1 <= len(icon) <= 40
                or icon.strip() != icon
                or not icon.isprintable()
            ):
                raise ValueError("Invalid icon")
        return icon


class Entry(WithIcon):
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    name: str = Field(min_length=1, max_length=40)
    account: str = Field(min_length=1, max_length=40)
    price: float = Field(ge=0.01, le=999999999, allow_inf_nan=False)
    cycle: Literal["Monthly", "Yearly", "Every 28 days", "Custom"]
    interval: int | None = Field(default=None, ge=1, le=999)
    unit: Literal["days", "weeks", "months", "years"] | None = None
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
        if (
            self.cycle == "Custom" or self.interval is not None or self.unit is not None
        ) and (not self.interval or not self.unit):
            raise ValueError("Missing frequency")
        return self


class Change(Model):
    kind: Literal["part", "once", "monthly", "rate"]
    value: float = Field(ge=0, le=999999999, allow_inf_nan=False)
    from_month: int = Field(alias="from", ge=0, le=600)
    to: int | None = Field(default=None, ge=1, le=600)
    mode: Literal["tenure", "emi"] | None = None
    term: int | None = Field(default=None, ge=1, le=600)
    date: str | None = Field(default=None, pattern=r"^\d{4}-\d\d-\d\d$")


class Loan(WithIcon):
    principal: float | None = Field(
        default=None, ge=1, le=999999999, allow_inf_nan=False
    )
    rate: float | None = Field(default=None, ge=0, le=100, allow_inf_nan=False)
    changes: list[Change] | None = Field(default=None, max_length=200)
    lender: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=400)
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    name: str = Field(min_length=1, max_length=40)
    type: Literal["Home", "Car", "Personal", "Mobile", "Education", "Business", "Other"]
    start: str = Field(pattern=r"^\d{4}-\d\d-\d\d$")
    amount: float = Field(ge=0.01, le=999999999, allow_inf_nan=False)
    end: str | None = Field(default=None, pattern=r"^\d{4}-\d\d-\d\d$")
    months: int = Field(ge=1, le=600)
    autoPaid: bool | None = None
    payments: list[str] = Field(max_length=600)

    @model_validator(mode="after")
    def validate_loan(self):
        Entry.text(self.name)
        Entry.calendar_date(self.start)
        if self.end is not None:
            Entry.calendar_date(self.end)
            first, last = date.fromisoformat(self.start), date.fromisoformat(self.end)
            count = (last.year - first.year) * 12 + last.month - first.month + 1
            if self.months != count or (count == 1 and first != last):
                raise ValueError("Final date must match loan term")
        has_reset = any(c.mode == "tenure" for c in self.changes or [])
        limit = 600 if has_reset else self.months
        if len(self.payments) > limit or round(self.amount, 2) != self.amount:
            raise ValueError("Invalid term or amount")
        if (self.principal is None) != (self.rate is None) or (
            self.changes and self.principal is None
        ):
            raise ValueError("Principal and rate required together")
        if any(round(v, 2) != v for v in (self.principal or 0, self.rate or 0)):
            raise ValueError("Invalid precision")
        seen = set()
        for item in self.changes or []:
            k, n = item.kind, item.from_month
            if (
                round(item.value, 2) != item.value
                or (k != "rate" and (not item.value or item.mode is not None))
                or (k == "rate" and item.value > 100)
            ):
                raise ValueError("Invalid adjustment")
            if k == "part":
                if not item.date or n > len(self.payments):
                    raise ValueError("Invalid payment position")
                Entry.calendar_date(item.date)
            elif not 1 <= n <= limit:
                raise ValueError("Invalid month")
            if item.to is not None and (
                k != "monthly" or not n <= item.to <= limit
            ):
                raise ValueError("Invalid range")
            if item.term is not None and (k != "rate" or item.term < n):
                raise ValueError("Invalid term")
            if k in ("rate", "once") and (k, n) in seen:
                raise ValueError("Duplicate event")
            seen.add((k, n))
        if self.principal is not None:
            self.validate_balance()
        for payment in self.payments:
            if payment not in ("imported", "assumed"):
                if not re.fullmatch(r"\d{4}-\d\d-\d\d", payment):
                    raise ValueError("Invalid payment")
                Entry.calendar_date(payment)
        return self

    def validate_balance(self):
        """Mirror the schedule in paise, including rate changes that keep the EMI."""
        balance = round(self.principal * 100)
        regular = round(self.amount * 100)
        rate = self.rate
        parts, changes, additions = {}, {}, {}
        for rule in self.changes or []:
            n = rule.from_month
            if rule.kind == "part":
                parts[n] = parts.get(n, 0) + round(rule.value * 100)
            elif rule.kind == "rate":
                changes[n] = rule
            else:
                end = n if rule.kind == "once" else rule.to or 600
                addition = round(rule.value * 100)
                additions[n] = additions.get(n, 0) + addition
                additions[end + 1] = additions.get(end + 1, 0) - addition
        extra = 0
        maturity = self.months
        limit = 600 if any(c.mode == "tenure" for c in changes.values()) else len(self.payments)
        for i in range(limit + 1):
            balance -= parts.get(i, 0)
            if balance < 0 or (not balance and i < len(self.payments)):
                raise ValueError("Payment exceeds balance")
            if not balance or i == maturity:
                if i < len(self.payments):
                    raise ValueError("Payment after payoff")
                break
            n = i + 1
            if n in changes:
                rule = changes[n]
                if rule.mode == "tenure":
                    projected = balance
                    for month in range(n, 601):
                        cost = (projected * round(rule.value * 100) + 60000) // 120000
                        if regular <= cost:
                            raise ValueError("EMI must reduce principal")
                        projected += cost - regular
                        if projected <= 0:
                            maturity = month
                            break
                    else:
                        raise ValueError("Tenure exceeds 600 months")
                else:
                    r = rule.value / 1200
                    end = maturity if maturity != self.months else (rule.term or self.months)
                    remaining = end - i
                    factor = (
                        r / -math.expm1(-remaining * math.log1p(r)) if r else 1 / remaining
                    )
                    regular = max(1, math.floor(balance * factor + 0.5))
                rate = rule.value
            interest = (balance * round(rate * 100) + 60000) // 120000
            if n < maturity and regular < interest:
                raise ValueError("Insufficient instalment")
            extra += additions.get(n, 0)
            balance = (
                max(0, balance + interest - regular - extra) if n < maturity else 0
            )


class Update(Model):
    accountKey: str | None = Field(default=None, max_length=64, exclude=True)
    loans: list[Loan] | None = Field(default=None, max_length=100)
    version: int = Field(ge=1)
    items: list[Entry] = Field(max_length=500)

    @model_validator(mode="after")
    def unique(self):
        if self.loans and len({loan.id for loan in self.loans}) != len(self.loans):
            raise ValueError("Duplicate loan")
        if len({item.id for item in self.items}) != len(self.items):
            raise ValueError("Duplicate entry")
        return self


class IconNames(Model):
    names: list[str] = Field(max_length=50)
