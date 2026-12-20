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
  const names = tools.map(tool => tool.name).sort();

  for (const expected of expectedTools) {
    if (!names.includes(expected)) {
      throw new Error(`Missing MCP tool: ${expected}`);
    }
  }

  // Validate the public wire schema, not just source declarations.
  for (const tool of tools) {
    if (!expectedTools.includes(tool.name)) continue;
    const description = tool.description ?? "";
    const example = description.match(/example:\s*(\{[^\n]*\})\s*$/i);
    if (!example) throw new Error(`Missing usage example: ${tool.name}`);
    const args = JSON.parse(example[1]);
    const properties = tool.inputSchema?.properties ?? {};
    for (const [key, schema] of Object.entries(properties)) {
      if (typeof schema.description !== "string" || !schema.description.trim()) {
        throw new Error(`Missing parameter description: ${tool.name}.${key}`);
      }
    }
    for (const key of Object.keys(args)) {
      if (!Object.hasOwn(properties, key)) throw new Error(`Unknown example parameter: ${tool.name}.${key}`);
    }
    for (const key of tool.inputSchema?.required ?? []) {
      if (!Object.hasOwn(args, key)) throw new Error(`Missing required example parameter: ${tool.name}.${key}`);
    }
    const mutating = ["once_setup_project", "once_apply_protection"].includes(tool.name);
    if (tool.annotations?.readOnlyHint !== !mutating ||
        tool.annotations?.destructiveHint !== mutating) {
      throw new Error(`Unexpected safety annotations: ${tool.name}`);
    }
    if (mutating && (!/explicit approval/i.test(description) ||
        args.confirm !== (tool.name === "once_setup_project" ? "SETUP" : "APPLY"))) {
      throw new Error(`Missing approval boundary: ${tool.name}`);
    }
  }
  console.log("ONCE MCP TOOL METADATA: PASS");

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
