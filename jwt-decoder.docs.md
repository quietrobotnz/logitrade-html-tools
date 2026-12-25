# JWT Decoder

Decode and inspect JSON Web Tokens (JWT) in the browser, without sending or saving them.

## Features

- Decodes as you type or paste, and says why when a token is not valid
- Three views: JSON, Decoded (each claim explained) and Encoded (the raw parts)
- Explains standard claims (`sub`, `iss`, `exp`, `iat` and others)
- Shows times as UTC dates, with the original number beside them
- Copy buttons for the header, the payload and each raw part
- Never saves tokens, and puts one in the address bar only when you press Share URL. Editing the token takes it out again

## Usage

1. Paste a JWT into the Token box
2. Read the Valid JWT or Invalid JWT label. Valid means the token could be read, not that its signature is good
3. Pick a view:
   - **JSON**: header and payload, indented
   - **Decoded**: a table of claims with plain names and dates
   - **Encoded**: the three raw base64url parts
4. Share URL copies a link that contains the token. Only send it to people you trust with the token

## URL Parameters

- `?jwt=<token>` - Opens the page with this token

## Technical Notes

- The signature is not checked. Checking it needs the issuer's key
- Everything runs in the browser; no data is sent anywhere
- Tokens are credentials, so the tool does not use `localStorage`. It deletes a token saved by an older version
- Links are limited to 1,500 characters. Longer links made earlier still open
- Decodes base64url (RFC 7515) as UTF-8, and requires the header and payload to be JSON objects

## Created

2026-01-29 - Initial implementation

## Updated

2026-12-25 - Moved to the shared themes and script. Tokens are no longer saved in the browser, Share warns that the link contains the token, each part has a Copy button, and the page says that the signature is not checked.
