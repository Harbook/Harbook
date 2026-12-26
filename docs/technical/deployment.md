# Deployment Guide

Harbook is designed to be deployed seamlessly on Vercel, but can also be containerized and deployed anywhere using Docker.

## Option 1: Vercel (Recommended)

1. Connect your GitHub repository to Vercel.
2. Add all required Environment Variables (see `.env.example`).
3. Vercel will automatically detect Next.js and build the project.
4. Run database migrations: `npx prisma migrate deploy` (can be added as a Vercel Build Command or GitHub Action).

## Option 2: Docker

1. Build the image: `docker build -t harbook .`
2. Run the container:
   ```bash
   docker run -p 3000:3000 \
     --env-file .env \
     harbook
   ```
