import {
  type Connection,
  Server,
  type WSMessage,
  routePartykitRequest,
} from "partyserver";

import type { DatabaseState } from "../shared";
/// <reference types="@cloudflare/workers-types" />
import { drizzle, type DrizzleSqliteDODatabase } from 'drizzle-orm/durable-sqlite';
import { migrate } from 'drizzle-orm/durable-sqlite/migrator';
import { eq, and } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import {
  architecturalProblemsTable,
  architecturalSolutionsTable,
  architecturalClarificationsTable,
  architecturalDecisionsTable,
  projectsTable,
  featuresTable,
  requirementsTable,
} from './db/schema';
/** @ts-ignore */
import migrations from './db/migrations/migrations';

interface Env {
  AI: Ai;
  ArchitectureAgent: DurableObjectNamespace<ArchitectureAgent>;
  Chat: DurableObjectNamespace<any>;
  GEMINI_API_KEY?: string;
  AI_GATEWAY_ACCOUNT_ID?: string;
  AI_GATEWAY_ID?: string;
}

interface RPCRequest {
  method: string;
  params: any[];
  id?: string;
}

interface RPCResponse {
  result?: any;
  error?: { code: number; message: string; data?: any };
  id?: string;
}

export class ArchitectureAgent extends Server<Env> {
  static options = { hibernate: true };
  db: DrizzleSqliteDODatabase;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.db = drizzle(ctx.storage, { logger: false });
  }

  onStart() {
    // Run migrations
    migrate(this.db, migrations);
  }

  async onMessage(connection: Connection, message: WSMessage) {
    try {
      const parsed = JSON.parse(message as string) as RPCRequest;
      
      // Handle RPC requests
      if (parsed.method && parsed.params) {
        const response = await this.handleRPC(parsed.method, parsed.params, connection.id);
        connection.send(JSON.stringify(response));
        return;
      }
    } catch (error) {
      console.error("Error handling message:", error);
      const errorResponse: RPCResponse = {
        error: {
          code: -32603,
          message: "Internal error",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
      connection.send(JSON.stringify(errorResponse));
    }
  }

  async handleRPC(method: string, params: any[], connectionId: string): Promise<RPCResponse> {
    try {
      switch (method) {
        case "identify_problem":
          return await this.identifyProblem(params[0], params[1]);
        case "propose_solution":
          return await this.proposeSolution(params[0], params[1]);
        case "ask_clarification":
          return await this.askClarification(params[0], params[1], params[2]);
        case "make_decision":
          return await this.makeDecision(params[0], params[1]);
        case "get_project_context":
          return await this.getProjectContext(params[0]);
        case "list_problems":
          return await this.listProblems(params[0]);
        case "list_solutions":
          return await this.listSolutions(params[0]);
        case "list_decisions":
          return await this.listDecisions(params[0]);
        default:
          return {
            error: {
              code: -32601,
              message: "Method not found",
            },
          };
      }
    } catch (error) {
      return {
        error: {
          code: -32603,
          message: "Internal error",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
    }
  }

  async identifyProblem(projectId: number, context: { context: string; scope: string }): Promise<RPCResponse> {
    try {
      const [problem] = await this.db
        .insert(architecturalProblemsTable)
        .values({
          project_id: projectId,
          context: context.context,
          scope: context.scope,
        })
        .returning();

      return { result: problem };
    } catch (error) {
      return {
        error: {
          code: -32603,
          message: "Failed to identify problem",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
    }
  }

  async proposeSolution(problemId: number, proposal: string): Promise<RPCResponse> {
    try {
      const [solution] = await this.db
        .insert(architecturalSolutionsTable)
        .values({
          problem_id: problemId,
          proposal: proposal,
          status: "new",
        })
        .returning();

      return { result: solution };
    } catch (error) {
      return {
        error: {
          code: -32603,
          message: "Failed to propose solution",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
    }
  }

  async askClarification(problemId: number, question: string, answeredBy: string): Promise<RPCResponse> {
    try {
      // Use AI to answer the question
      const problem = await this.db
        .select()
        .from(architecturalProblemsTable)
        .where(eq(architecturalProblemsTable.id, problemId))
        .limit(1);

      if (problem.length === 0) {
        return {
          error: {
            code: -32602,
            message: "Problem not found",
          },
        };
      }

      // Get project context
      const projectContext = await this.getProjectContextData(problem[0].project_id);

      // Use AI to generate answer
      const answer = await this.generateClarificationAnswer(
        problem[0],
        question,
        projectContext
      );

      const [clarification] = await this.db
        .insert(architecturalClarificationsTable)
        .values({
          problem_id: problemId,
          answered_by: answeredBy,
          question: question,
          answer: answer,
        })
        .returning();

      return { result: clarification };
    } catch (error) {
      return {
        error: {
          code: -32603,
          message: "Failed to ask clarification",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
    }
  }

  async makeDecision(projectId: number, decisionData: {
    tag: string;
    gist: string;
    requirement: string;
    rationale: string;
    priority?: string;
    stakeholders?: string;
    status?: string;
    owner?: string;
    author: string;
    assumptions?: string;
    risks?: string;
    defined?: string;
  }): Promise<RPCResponse> {
    try {
      // Check if decision with this tag already exists
      const existing = await this.db
        .select()
        .from(architecturalDecisionsTable)
        .where(eq(architecturalDecisionsTable.tag, decisionData.tag))
        .limit(1);

      let decision;
      if (existing.length > 0) {
        // Update existing decision (new revision)
        const [updated] = await this.db
          .update(architecturalDecisionsTable)
          .set({
            ...decisionData,
            revision: existing[0].revision + 1,
            date: new Date(),
            updated_at: new Date(),
          })
          .where(eq(architecturalDecisionsTable.id, existing[0].id))
          .returning();
        decision = updated;
      } else {
        // Create new decision
        const [created] = await this.db
          .insert(architecturalDecisionsTable)
          .values({
            project_id: projectId,
            ...decisionData,
            status: decisionData.status || "draft",
            revision: 1,
          })
          .returning();
        decision = created;
      }

      return { result: decision };
    } catch (error) {
      return {
        error: {
          code: -32603,
          message: "Failed to make decision",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
    }
  }

  async getProjectContext(projectId: number): Promise<RPCResponse> {
    try {
      const context = await this.getProjectContextData(projectId);
      return { result: context };
    } catch (error) {
      return {
        error: {
          code: -32603,
          message: "Failed to get project context",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
    }
  }

  async getProjectContextData(projectId: number) {
    // Get project
    const projects = await this.db
      .select()
      .from(projectsTable)
      .where(eq(projectsTable.id, projectId))
      .limit(1);

    if (projects.length === 0) {
      throw new Error("Project not found");
    }

    const project = projects[0];

    // Get all features for this project
    const features = await this.db
      .select()
      .from(featuresTable)
      .where(eq(featuresTable.project_id, projectId));

    // Get all requirements for this project
    const requirements = await this.db
      .select()
      .from(requirementsTable)
      .where(eq(requirementsTable.project_id, projectId));

    // Get all architectural decisions for this project
    const decisions = await this.db
      .select()
      .from(architecturalDecisionsTable)
      .where(eq(architecturalDecisionsTable.project_id, projectId));

    // Get all problems for this project
    const problems = await this.db
      .select()
      .from(architecturalProblemsTable)
      .where(eq(architecturalProblemsTable.project_id, projectId));

    return {
      project,
      features,
      requirements,
      decisions,
      problems,
    };
  }

  async listProblems(projectId: number): Promise<RPCResponse> {
    try {
      const problems = await this.db
        .select()
        .from(architecturalProblemsTable)
        .where(eq(architecturalProblemsTable.project_id, projectId));

      return { result: problems };
    } catch (error) {
      return {
        error: {
          code: -32603,
          message: "Failed to list problems",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
    }
  }

  async listSolutions(problemId: number): Promise<RPCResponse> {
    try {
      const solutions = await this.db
        .select()
        .from(architecturalSolutionsTable)
        .where(eq(architecturalSolutionsTable.problem_id, problemId));

      return { result: solutions };
    } catch (error) {
      return {
        error: {
          code: -32603,
          message: "Failed to list solutions",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
    }
  }

  async listDecisions(projectId: number): Promise<RPCResponse> {
    try {
      const decisions = await this.db
        .select()
        .from(architecturalDecisionsTable)
        .where(eq(architecturalDecisionsTable.project_id, projectId));

      return { result: decisions };
    } catch (error) {
      return {
        error: {
          code: -32603,
          message: "Failed to list decisions",
          data: error instanceof Error ? error.message : "Unknown error",
        },
      };
    }
  }

  async generateClarificationAnswer(
    problem: { context: string; scope: string },
    question: string,
    projectContext: any
  ): Promise<string> {
    try {
      // Use Gemini API - smartest model for technical decisions
      // Using gemini-1.5-pro for best reasoning capabilities
      const apiKey = this.env.GEMINI_API_KEY;
      const accountId = this.env.AI_GATEWAY_ACCOUNT_ID;
      const gatewayId = this.env.AI_GATEWAY_ID;
      
      if (!apiKey) {
        throw new Error("GEMINI_API_KEY not configured");
      }

      // Use Cloudflare AI Gateway if configured, otherwise use direct API
      const useGateway = accountId && gatewayId;

      const systemPrompt = `You are an expert software architect helping to clarify architectural problems. 
You have access to the project context including features, requirements, and previous architectural decisions.
Provide clear, technical, and actionable answers to questions about architectural problems.
Be specific, reference the project context when relevant, and provide actionable guidance.`;

      const userPrompt = `Project Context:
${JSON.stringify(projectContext, null, 2)}

Architectural Problem:
Context: ${problem.context}
Scope: ${problem.scope}

Question: ${question}

Please provide a detailed technical answer.`;

      if (useGateway) {
        // Use OpenAI-compatible endpoint via AI Gateway (simpler!)
        const baseUrl = `https://gateway.ai.cloudflare.com/v1/${accountId}/${gatewayId}/compat`;
        const models = ["gemini-2.5-flash", "gemini-1.5-flash", "gemini-1.5-pro", "gemini-pro"];
        
        for (const model of models) {
          try {
            const response = await fetch(`${baseUrl}/chat/completions`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${apiKey}`,
              },
              body: JSON.stringify({
                model: `google-ai-studio/${model}`,
                messages: [
                  { role: "system", content: systemPrompt },
                  { role: "user", content: userPrompt },
                ],
                temperature: 0.7,
                max_tokens: 2048,
              }),
            });
            
            if (response.ok) {
              const data = await response.json() as {
                choices?: Array<{
                  message?: {
                    content?: string;
                  };
                }>;
              };
              if (data.choices && data.choices[0] && data.choices[0].message) {
                console.log(`[Architecture Agent] Successfully used model: ${model} via AI Gateway`);
                return data.choices[0].message.content || "No response generated.";
              }
            } else if (response.status === 404 && model !== models[models.length - 1]) {
              console.log(`[Architecture Agent] Model ${model} not available, trying next...`);
              continue;
            } else {
              const errorText = await response.text();
              throw new Error(`Gemini API error: ${response.status} - ${errorText}`);
            }
          } catch (error) {
            if (model === models[models.length - 1]) {
              throw error;
            }
            console.warn(`[Architecture Agent] Error with ${model}, trying next model...`);
          }
        }
        throw new Error("All Gemini models failed via AI Gateway");
      } else {
        // Direct Google AI Studio API (provider-native)
        const baseUrl = `https://generativelanguage.googleapis.com/v1`;
        const models = ["gemini-1.5-flash", "gemini-1.5-pro", "gemini-pro"];
        
        for (const model of models) {
          try {
            const response = await fetch(`${baseUrl}/models/${model}:generateContent?key=${apiKey}`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      {
                        text: `${systemPrompt}\n\n${userPrompt}`,
                      },
                    ],
                  },
                ],
                generationConfig: {
                  temperature: 0.7,
                  topK: 40,
                  topP: 0.95,
                  maxOutputTokens: 2048,
                },
              }),
            });

            if (response.ok) {
              const data = await response.json() as {
                candidates?: Array<{
                  content?: {
                    parts?: Array<{ text?: string }>;
                  };
                }>;
              };
              if (data.candidates && data.candidates[0] && data.candidates[0].content) {
                console.log(`[Architecture Agent] Successfully used model: ${model} (direct API)`);
                return data.candidates[0].content.parts?.[0]?.text || "No response generated.";
              }
            } else if (response.status === 404 && model !== models[models.length - 1]) {
              console.log(`[Architecture Agent] Model ${model} not available, trying next...`);
              continue;
            } else {
              const errorText = await response.text();
              throw new Error(`Gemini API error: ${response.status} - ${errorText}`);
            }
          } catch (error) {
            if (model === models[models.length - 1]) {
              throw error;
            }
            console.warn(`[Architecture Agent] Error with ${model}, trying next model...`);
          }
        }
        throw new Error("All Gemini models failed");
      }
    } catch (error) {
      console.error("Error generating clarification answer with Gemini:", error);
      
      // Fallback to Cloudflare AI if Gemini fails
      try {
        const fallbackResponse = await this.env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
          messages: [
            {
              role: "system",
              content: "You are an expert software architect. Provide clear technical answers.",
            },
            {
              role: "user",
              content: `Problem: ${problem.context}\nScope: ${problem.scope}\nQuestion: ${question}`,
            },
          ],
        });
        return fallbackResponse.response || "Unable to generate answer at this time.";
      } catch (fallbackError) {
        console.error("Fallback model also failed:", fallbackError);
        return `Unable to generate answer at this time. Error: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    }
  }
}

export default {
  async fetch(request, env) {
    return (
      (await routePartykitRequest(request, { ...env })) ||
      new Response("Not found", { status: 404 })
    );
  },
};

