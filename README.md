# Inbox Prototype

A **Next.js (App Router)** inbox prototype using **Dgraph GraphQL** with **NextAuth** sign-in.

## What's included

- **Next.js** app (`src/app`) with a home page, sign-in page, and an inbox page.
- **Auth** via **NextAuth** (Google OAuth, email and password credentials, and Facebook for Business), using the **Dgraph adapter**.
- **Data** via **Dgraph GraphQL** and **Apollo Client** (queries and mutations, and optional GraphQL WebSocket subscriptions).
- **Real-time chat events** in the inbox via `chat-sdk-ts`, connecting to `ws://localhost:3001`.
- **Webhook and API routes** to ingest messages and events (Mailgun inbound email, Facebook webhook, Google Business Messages webhook, Google Business Profile Pub/Sub).
- **Dgraph Lambda** custom resolvers (`src/lambda-resolvers.js`) and an API route to deploy them.

## Main pages

**`/sign-in`** sign-in UI (Google, Facebook, or email and password)  
**`/inbox`** conversations and messages

## Inbox overview

The inbox UI is in `src/app/inbox/components/InboxView.tsx` and combines:

- A **paged conversation list** (GraphQL offset/limit)
- A **message timeline** that merges `messages` and `webchatMessages` and chunks them by day
- **Read/unread state**, including a bulk update mutation implemented in Dgraph Lambda
- A **WebSocket client** that reacts to server events like new messages, assignment, tagging, and moving or copying conversations

## Key files

**`src/app/inbox/components/InboxView.tsx`** main inbox UI (conversations, messages, controls)  
**`src/app/api/*`** webhook and utility routes  
**`src/lib/*`** auth and Apollo setup, shared helpers  
**`schema.graphql`** GraphQL schema  
**`src/lambda-resolvers.js`** Dgraph Lambda custom mutations

## Getting started

### Prerequisites

- Node.js installed
- A **Dgraph GraphQL** endpoint + API key
- OAuth credentials for the providers you want to use (Google and Facebook)

### Setup

```bash
npm install
npm run dev
```

Then open [http://localhost:3000](http://localhost:3000).

### Production build

```bash
npm run build
npm run start
```

## API routes

- `GET/POST /api/auth/[...nextauth]` NextAuth
- `POST /api/extendSession` Extend session JWT and update the Dgraph `Session` record
- `POST /api/deployLambda` Deploy `src/lambda-resolvers.js` to Dgraph Cloud (base64)
- `POST /api/mailgun/inboundEmail` Parse Mailgun-style `multipart/form-data` and store inbound email and attachments
- `GET/POST /api/facebook/webhook` Facebook webhook verification and inbound message persistence
- `GET /facebook/getPageToken` Fetch a managed page token using the signed-in Facebook session
- `POST /api/google/bm/onboard` Create a Google Business Messages brand and agent, set a webhook, store a secret in Dgraph
- `POST /api/google/bm/webhook` Verify `X-Goog-Signature` and store inbound Google BM messages
- `POST /api/google/pubsub/gbp` Pub/Sub push handler for Google Business Profile review and Q&A events
- `POST /api/upload` Upload multipart attachments to S3

## Dgraph schema and Lambda

- `schema.graphql` GraphQL schema (Users, Sessions, Conversations, and Messages, with channel-specific entities).
- `src/lambda-resolvers.js` custom mutations:
  - `bulkUpdateConversationsReadStatus`
  - `sendEmail`
  - `sendFacebookMessage`

## Scripts

```bash
npm run lint
```

## Tests

Jest is configured in `jest.config.js`.

```bash
npx jest
```

## Environment variables used

This repo reads these `process.env.*` values in code:

### Core and Dgraph

- `SECRET`
- `DGRAPH_GRAPHQL_ENDPOINT`
- `DGRAPH_GRAPHQL_KEY`
- `AUTH_HEADER`
- `NEXT_PUBLIC_DGRAPH_GRAPHQL_ENDPOINT`
- `NEXT_PUBLIC_DGRAPH_GRAPHQL_WS_ENDPOINT`
- `NEXT_PUBLIC_DGRAPH_ENDPOINT`
- `NEXT_PUBLIC_DGRAPH_GRAPH_API_KEY`

### Google (NextAuth, Business Messages, and GBP)

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_PARTNER_ID`
- `GOOGLE_BM_WEBHOOK_URL`
- `GOOGLE_BM_WEBHOOK_SECRET`
- `GOOGLE_PROJECT_ID`

### Facebook

- `FACEBOOK_CLIENT_ID`
- `FACEBOOK_CLIENT_SECRET`
- `FACEBOOK_APP_SECRET`
- `FACEBOOK_VERIFY_TOKEN`

### AWS and S3

- `AWS_REGION`
- `S3_BUCKET_NAME`

### Dgraph Cloud Lambda deploy

- `DGRAPH_DEPLOYMENT_ID`
- `DGRAPH_TENANT_ID`
- `DGRAPH_CEREBRO_ENDPOINT`
- `CEREBRO_JWT`

## Notes

Dgraph Cloud hosting is no longer offered. This repo uses Dgraph's GraphQL API and Lambda patterns and can be pointed at a self-hosted Dgraph deployment.

## License

Licensed under the Apache License, Version 2.0. See `LICENSE`.
