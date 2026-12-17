#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

// AUTOMATIC_QA_BASE_URL points at a self-hosted grader; the default is the public Arclay instance.
const server = createServer({ baseUrl: process.env.AUTOMATIC_QA_BASE_URL });
await server.connect(new StdioServerTransport());
