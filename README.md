# AI Playground - MCP Plugins

This repository contains open-source MCP (Model Context Protocol) plugins for the AI Playground chatbot platform.

## Installation

These plugins are automatically loaded during the Docker build process when deploying AI Playground.

### Coolify Configuration

Add these build arguments in your Coolify deployment settings:

```
PLUGIN_REPO_URL=https://github.com/c2s-bouygues/c2s.aiplayground.opensource.git
PLUGIN_BRANCH=main
ENABLED_PLUGINS=weather  # comma-separated, or empty for all
```

### Local Development (with AI Playground)

```bash
# In the AI Playground directory
npm run plugins:fetch https://github.com/c2s-bouygues/c2s.aiplayground.opensource.git main
npm run dev
```

## Plugin Playground

This repository includes a built-in test interface to quickly develop and test plugins without needing the full AI Playground platform.

### Quick Start

```bash
# Clone this repository
git clone https://github.com/c2s-bouygues/c2s.aiplayground.opensource.git
cd c2s.aiplayground.opensource

# Install dependencies
npm install

# Copy and configure environment variables
cp .env.example .env
# Edit .env with your API keys

# Start the playground
npm run dev
```

Open http://localhost:5173 in your browser to access the Plugin Playground.

### Features

- **Plugin browser**: View all available plugins and their metadata
- **Configuration editor**: Set environment variables and plugin config
- **Tool tester**: Execute tools with custom parameters
- **Result viewer**: See tool execution results in real-time

### Adding a New Plugin

1. Create a new directory in `plugins/`:
   ```bash
   mkdir plugins/my-plugin
   ```

2. Create the required files:
   - `manifest.json` - Plugin metadata
   - `index.ts` - Plugin export
   - `tools/` - Tool implementations

3. Import your plugin in `src/lib/server/plugin-loader.ts`:
   ```typescript
   import myPlugin from '../../../plugins/my-plugin';

   const loadedPlugins: PluginExport[] = [
     weatherPlugin,
     pixabayPlugin,
     fetchPlugin,
     bingPlugin,
     myPlugin  // Add your plugin here
   ];
   ```

4. Restart the dev server - your plugin will appear in the playground!

## Available Plugins

| Plugin | Category | Description | Required env vars | Status |
|--------|----------|-------------|-------------------|--------|
| `weather` | utility | Demo plugin returning mock weather data | — | Ready |
| `pixabay` | search | Search for royalty-free images via Pixabay | `PIXABAY_API_KEY` | Ready |
| `fetch` | utility | Fetch and parse web page content as Markdown | — | Ready |
| `bing` | search | Web search via an Azure AI Foundry agent with Bing grounding | `AZURE_FOUNDRY_BING_ENDPOINT` `AZURE_FOUNDRY_BING_API_KEY` | Ready |
| `staan` | search | AI-optimized web search via Staan (Qwant) with semantically scored snippets | `STAAN_API_KEY` (fallback — key is a plugin config param) | Ready |
| `atlassian` | productivity | Jira, Confluence, JSM, Bitbucket, Compass, Loom via the official Atlassian MCP Server (dynamic tool discovery, per-user OAuth 2.1 or headless API token) | — (config: OAuth client or `ATLASSIAN_API_TOKEN` fallback) | Ready |
| `snowflake` | data | Snowflake Cortex Agents managed MCP servers (dynamic tool discovery, per-user OAuth) | — (config: Snowflake OAuth integration) | Ready |
| `snowflake_pat` | data | Snowflake Cortex Agents managed MCP servers authenticated with a Programmatic Access Token — no OAuth flow, all users share the PAT owner's identity | — (config: PAT per server or account-wide) | Ready |
| `glpi` | glpi | IT ticketing via the GLPI REST API: create tickets, read the current user's tickets (comments, technicians, solution), comment on them, GLPI 11 forms as a guide | — (config, or `GLPI_API_BASE_URL` `GLPI_USER_TOKEN` `GLPI_APP_TOKEN` `GLPI_IGNORE_SSL` which take priority over the config) | Ready |
| `sage_x3` | sage_x3 | Read-only access to Sage X3 through its REST web services: items, stock, business partners, sales orders, under each user's own permissions (per-user OAuth 2.0 + PKCE) | — (config: OAuth client and Sage X3 URL) | Not yet validated on a real instance |

## Creating a Plugin

Each plugin must have:

1. A `manifest.json` with metadata and tool declarations
2. An `index.ts` exporting the plugin definition
3. Tool implementations in `tools/` directory

### Plugin Structure

```
plugins/
└── my-plugin/
    ├── manifest.json      # Plugin metadata
    ├── index.ts           # Main export
    └── tools/
        └── my-tool.ts     # Tool implementation
```

### Manifest Example

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "description": "Description of what the plugin does",
  "author": "Your Name",
  "license": "MIT",
  "icon": "hugeicons:puzzle",
  "category": "utility",
  "requiredEnvVars": ["MY_API_KEY"],
  "optionalEnvVars": [],
  "configSchema": {
    "type": "object",
    "title": "Configuration",
    "properties": {
      "defaultValue": {
        "type": "string",
        "title": "Default Value",
        "default": "example"
      }
    }
  },
  "tools": [
    {
      "id": "my_tool",
      "name": "My Tool",
      "description": "What the tool does",
      "systemPromptInstructions": {
        "fr": "- my_plugin_my_tool: Description en francais",
        "en": "- my_plugin_my_tool: English description"
      }
    }
  ]
}
```

### Tool Implementation Example

```typescript
import { tool, jsonSchema } from 'ai';
import type { PluginContext, AnyTool } from '../../../../src/lib/server/mcp/plugins/types';

interface MyToolParams {
  input: string;
}

export function createMyTool(context: PluginContext): AnyTool {
  return tool({
    description: 'Tool description for the LLM',
    inputSchema: jsonSchema<MyToolParams>({
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Input parameter' }
      },
      required: ['input']
    }),
    execute: async (params) => {
      context.logger.info('Executing tool', { input: params.input });

      // Your logic here
      const result = `Processed: ${params.input}`;

      return {
        message: result,
        success: true
      };
    }
  });
}
```

## License

MIT License - See [LICENSE](LICENSE) for details.
