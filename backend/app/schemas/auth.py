from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, StringConstraints

AccountEmail = Annotated[EmailStr, Field(max_length=255)]


class RegisterRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    email: AccountEmail
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: AccountEmail
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class VerifyRegistrationRequest(BaseModel):
    email: AccountEmail
    code: str = Field(pattern=r"^[0-9]{6}$")


class EmailRequest(BaseModel):
    email: AccountEmail


class MessageResponse(BaseModel):
    message: str


class ConfirmPasswordReset(VerifyRegistrationRequest):
    password: str = Field(min_length=8, max_length=128)
