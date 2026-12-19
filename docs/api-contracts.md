# API Documentation

## Overview

The Harbook platform provides a comprehensive set of APIs for content management, user interactions, and marketplace operations. This document describes the available endpoints and their usage.

## Authentication

All authenticated endpoints require a valid session token. Tokens are automatically managed via secure HTTP-only cookies in the web interface.

## Core API Areas

### Content Management

- **Articles**: Create, edit, publish, and manage articles
- **Books**: Manage multi-chapter books with chapter ordering
- **Chapters**: Add, reorder, and publish book chapters
- **Categories**: Browse and filter content by category
- **Tags**: Tag content for discoverability

### Social Features

- **Posts**: Share updates and thoughts with followers
- **Comments**: Engage with content through comments and replies
- **Likes**: Express appreciation for content
- **Follows**: Build your network by following authors
- **Bookmarks**: Save content for later reading

### Marketplace

- **Products**: List content for sale
- **Checkout**: Secure payment processing
- **Orders**: Track purchases and sales
- **Refunds**: Process refunds within the refund window

### Wallet & Earnings

- **Wallet**: View available balance and pending earnings
- **Payouts**: Request withdrawals to your bank account
- **Earnings**: Track revenue, fees, and net earnings
- **Transactions**: View complete transaction history

### Subscriptions

- **Plans**: Browse available subscription tiers
- **Subscribe**: Upgrade your account
- **Manage**: View and cancel active subscriptions

### Notifications

- **In-App**: Real-time notifications for activity
- **Email**: Configurable email notifications
- **Preferences**: Customize notification settings

## Rate Limiting

All endpoints are rate-limited to ensure fair usage and platform stability. Rate limits vary by endpoint and user tier.

## Error Handling

The API uses standard HTTP status codes and returns structured error responses with:

- Error code
- Human-readable message
- Field-specific validation errors (when applicable)

## Pagination

List endpoints support pagination with `page` and `pageSize` query parameters. Responses include metadata with total counts and page information.

## Learn More

For detailed API specifications and interactive documentation, contact the platform administrator or refer to the developer portal.
