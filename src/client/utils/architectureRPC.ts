import { usePartySocket } from "partysocket/react";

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

export function useArchitectureRPC(room: string) {
  const socket = usePartySocket({
    party: "architecture-agent",
    room,
  });

  const call = async (method: string, ...params: any[]): Promise<any> => {
    return new Promise((resolve, reject) => {
      const id = Math.random().toString(36).substring(7);
      
      const request: RPCRequest = {
        method,
        params,
        id,
      };

      const timeout = setTimeout(() => {
        reject(new Error("RPC call timeout"));
      }, 30000); // 30 second timeout

      const messageHandler = (event: MessageEvent) => {
        try {
          const response = JSON.parse(event.data as string) as RPCResponse;
          if (response.id === id) {
            clearTimeout(timeout);
            socket.removeEventListener("message", messageHandler);
            if (response.error) {
              reject(new Error(response.error.message || "RPC error"));
            } else {
              resolve(response.result);
            }
          }
        } catch (error) {
          // Not our response, ignore
        }
      };

      socket.addEventListener("message", messageHandler);
      socket.send(JSON.stringify(request));
    });
  };

  return {
    // Problem management
    identifyProblem: (projectId: number, context: { context: string; scope: string }) =>
      call("identify_problem", projectId, context),
    
    // Solution management
    proposeSolution: (problemId: number, proposal: string) =>
      call("propose_solution", problemId, proposal),
    
    // Clarification
    askClarification: (problemId: number, question: string, answeredBy: string = "agent") =>
      call("ask_clarification", problemId, question, answeredBy),
    
    // Decision making
    makeDecision: (projectId: number, decisionData: {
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
    }) => call("make_decision", projectId, decisionData),
    
    // Context and queries
    getProjectContext: (projectId: number) =>
      call("get_project_context", projectId),
    
    listProblems: (projectId: number) =>
      call("list_problems", projectId),
    
    listSolutions: (problemId: number) =>
      call("list_solutions", problemId),
    
    listDecisions: (projectId: number) =>
      call("list_decisions", projectId),
  };
}

