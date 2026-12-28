import swaggerUi from "swagger-ui-express";
import { Express } from "express";

const swaggerDocument = {
  openapi: "3.0.0",
  info: {
    title: "Healthcare & Diagnostic Center API",
    version: "1.0.0",
    description:
      "Multi-branch healthcare and diagnostic center management API. Authentication is handled by Better Auth (email/password + session), with JWT access/refresh tokens issued for role-based API access.",
  },
  servers: [
    {
      url: "http://localhost:5000",
      description: "Local development server",
    },
  ],
  tags: [
    { name: "Health", description: "Server health check" },
    { name: "Auth", description: "Better Auth endpoints" },
  ],
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Check server health",
        responses: {
          "200": {
            description: "Server is running",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status: { type: "string", example: "ok" },
                    service: {
                      type: "string",
                      example: "healthcare-server",
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/api/auth/sign-up/email": {
      post: {
        tags: ["Auth"],
        summary: "Register a new user (default role: PATIENT)",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "email", "password"],
                properties: {
                  name: { type: "string", example: "Test Patient" },
                  email: {
                    type: "string",
                    format: "email",
                    example: "patient@demo.health",
                  },
                  password: {
                    type: "string",
                    format: "password",
                    example: "Demo@1234",
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "User registered successfully" },
          "400": { description: "Validation error or email already exists" },
        },
      },
    },
    "/api/auth/sign-in/email": {
      post: {
        tags: ["Auth"],
        summary: "Sign in with email and password",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: {
                    type: "string",
                    format: "email",
                    example: "admin@demo.health",
                  },
                  password: {
                    type: "string",
                    format: "password",
                    example: "Demo@1234",
                  },
                },
              },
            },
          },
        },
        responses: {
          "200": { description: "Signed in, session cookie set" },
          "401": { description: "Invalid email or password" },
        },
      },
    },
    "/api/auth/get-session": {
      get: {
        tags: ["Auth"],
        summary: "Get current session and user",
        responses: {
          "200": { description: "Current session, or null if not signed in" },
        },
      },
    },
    "/api/auth/sign-out": {
      post: {
        tags: ["Auth"],
        summary: "Sign out current session",
        responses: {
          "200": { description: "Signed out successfully" },
        },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
  },
};

export function setupSwagger(app: Express) {
  app.use(
    "/api-docs",
    swaggerUi.serve,
    swaggerUi.setup(swaggerDocument, {
      customSiteTitle: "Healthcare API Docs",
    })
  );
}