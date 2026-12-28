import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const expectedTools = [
  "once_assess_project",
  "once_explain_risk",
  "once_plan_setup",
  "once_setup_project",
  "once_plan_protection",
  "once_apply_protection",
  "once_verify_connection",
  "once_live_proof"
];

const client = new Client({
  name: "once-mcp-smoke",
  version: "0.1.0"
});

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["dist/index.js"]
});

try {
  await client.connect(transport);

  const serverVersion = client.getServerVersion();
  if (serverVersion?.name !== "once-agent" || serverVersion.version !== "0.2.2") {
    throw new Error(
      `Unexpected MCP server identity/version: ${JSON.stringify(serverVersion)}`
    );
  }

  const { tools } = await client.listTools();
  for (const tool of tools) {
    const example = tool.inputSchema.examples?.[0];
    if (!example || typeof example !== "object" || Array.isArray(example)) {
      throw new Error("Missing input example for " + tool.name);
    }
    for (const field of tool.inputSchema.required ?? []) {
      if (!Object.hasOwn(example, field)) throw new Error("Missing example field " + field);
    }
    for (const [field, value] of Object.entries(example)) {
      const property = tool.inputSchema.properties?.[field];
      if (!property || property.type !== typeof value || ("const" in property && property.const !== value)) {
        throw new Error("Invalid example field " + tool.name + "." + field);
      }
    }
    for (const [name, schema] of Object.entries(tool.inputSchema.properties ?? {})) {
      if (!schema.description?.trim()) {
        throw new Error(`Missing input description for ${tool.name}.${name}`);
      }
    }
  }
  const names = tools.map(tool => tool.name).sort();

  for (const expected of expectedTools) {
    if (!names.includes(expected)) {
      throw new Error(`Missing MCP tool: ${expected}`);
    }
  }

  const assessment = await client.callTool({
    name: "once_assess_project",
    arguments: {
      projectPath: process.cwd(),
      includeEstimates: false
    }
  });

  if (assessment.isError) {
    throw new Error(
      `once_assess_project returned isError=true: ${JSON.stringify(assessment.content)}`
    );
  }

  const risk = await client.callTool({
    name: "once_explain_risk",
    arguments: {
      operation: "Issue a customer refund",
      retryScenario: "The provider accepted the refund but the response timed out"
    }
  });

  if (risk.isError) {
    throw new Error("once_explain_risk returned isError=true");
  }

  const proof = await client.callTool({
    name: "once_live_proof",
    arguments: {}
  });

  if (proof.isError) {
    throw new Error("once_live_proof returned isError=true");
  }

  console.log("ONCE MCP SMOKE: PASS");
  console.log(`Tools discovered: ${names.length}`);
  console.log(names.join("\n"));
} finally {
  await client.close();
}
