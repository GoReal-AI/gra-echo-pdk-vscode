import * as vscode from "vscode";

interface OperatorInfo {
  name: string;
  type: "comparison" | "unary" | "ai";
  signature: string;
  description: string;
  snippet: string;
}

const OPERATORS: OperatorInfo[] = [
  {
    name: "equals",
    type: "comparison",
    signature: "(value: string | number) => boolean",
    description: "Exact equality check (case-insensitive for strings)",
    snippet: "#equals(${1:value})",
  },
  {
    name: "contains",
    type: "comparison",
    signature: "(value: string) => boolean",
    description: "Check if string or array contains value",
    snippet: "#contains(${1:value})",
  },
  {
    name: "matches",
    type: "comparison",
    signature: "(pattern: regex) => boolean",
    description: "Regex pattern matching",
    snippet: "#matches(${1:pattern})",
  },
  {
    name: "in",
    type: "comparison",
    signature: "(...values: string[]) => boolean",
    description: "Check if value is in a comma-separated list",
    snippet: "#in(${1:value1,value2})",
  },
  {
    name: "gt",
    type: "comparison",
    signature: "(n: number) => boolean",
    description: "Greater than comparison",
    snippet: "#gt(${1:number})",
  },
  {
    name: "gte",
    type: "comparison",
    signature: "(n: number) => boolean",
    description: "Greater than or equal comparison",
    snippet: "#gte(${1:number})",
  },
  {
    name: "lt",
    type: "comparison",
    signature: "(n: number) => boolean",
    description: "Less than comparison",
    snippet: "#lt(${1:number})",
  },
  {
    name: "lte",
    type: "comparison",
    signature: "(n: number) => boolean",
    description: "Less than or equal comparison",
    snippet: "#lte(${1:number})",
  },
  {
    name: "exists",
    type: "unary",
    signature: "() => boolean",
    description: "Check if variable is defined and not empty",
    snippet: "#exists",
  },
  {
    name: "ai_judge",
    type: "ai",
    signature: "(question: string) => boolean",
    description: "LLM-evaluated boolean condition",
    snippet: "#ai_judge(${1:Is this appropriate?})",
  },
];

const DIRECTIVES = [
  {
    label: "[#IF",
    snippet: "[#IF {{${1:variable}}} #${2:equals}(${3:value})]",
    description: "Conditional IF block",
  },
  {
    label: "[ELSE IF",
    snippet: "[ELSE IF {{${1:variable}}} #${2:equals}(${3:value})]",
    description: "ELSE IF clause",
  },
  {
    label: "[ELSE]",
    snippet: "[ELSE]",
    description: "ELSE clause",
  },
  {
    label: "[END IF]",
    snippet: "[END IF]",
    description: "End IF block",
  },
  {
    label: "[#SECTION",
    snippet: '[#SECTION name="${1:name}"]',
    description: "Reusable section definition",
  },
  {
    label: "[END SECTION]",
    snippet: "[END SECTION]",
    description: "End SECTION block",
  },
  {
    label: "[#IMPORT",
    snippet: "[#IMPORT ${1:./path/to/file.echo}]",
    description: "Import another Echo template",
  },
  {
    label: "[#INCLUDE",
    snippet: "[#INCLUDE ${1:section_name}]",
    description: "Include a defined section",
  },
];

export class EchoCompletionProvider
  implements vscode.CompletionItemProvider
{
  provideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position
  ): vscode.CompletionItem[] {
    const lineText = document.lineAt(position).text;
    const textBeforeCursor = lineText.substring(0, position.character);

    // Inside a control block condition (after [#IF or [ELSE IF) — suggest operators
    if (this.isInsideCondition(textBeforeCursor)) {
      return this.getOperatorCompletions(textBeforeCursor);
    }

    // At line start or after whitespace — suggest directives
    if (this.isAtDirectivePosition(textBeforeCursor)) {
      return this.getDirectiveCompletions();
    }

    // After # — suggest operators or directives
    if (textBeforeCursor.endsWith("#")) {
      return [
        ...this.getOperatorCompletions(textBeforeCursor),
        ...this.getContextCompletion(),
      ];
    }

    return [];
  }

  private isInsideCondition(text: string): boolean {
    // Check if we're inside [#IF ...] or [ELSE IF ...] and after }}
    const lastIfOpen = Math.max(
      text.lastIndexOf("[#IF"),
      text.lastIndexOf("[ELSE IF")
    );
    if (lastIfOpen === -1) return false;

    const lastClose = text.lastIndexOf("]");
    // We're inside a condition if we opened an IF but haven't closed it
    return lastClose < lastIfOpen;
  }

  private isAtDirectivePosition(text: string): boolean {
    const trimmed = text.trimStart();
    return trimmed === "" || trimmed === "[" || trimmed.startsWith("[#");
  }

  private getOperatorCompletions(
    textBeforeCursor: string
  ): vscode.CompletionItem[] {
    // Determine prefix after # for filtering
    const hashMatch = textBeforeCursor.match(/#([a-zA-Z_]*)$/);
    const prefix = hashMatch ? hashMatch[1] : "";

    return OPERATORS.filter(
      (op) => !prefix || op.name.startsWith(prefix)
    ).map((op) => {
      const item = new vscode.CompletionItem(
        `#${op.name}`,
        vscode.CompletionItemKind.Function
      );
      item.insertText = new vscode.SnippetString(op.snippet);
      item.detail = `${op.type} operator — ${op.signature}`;
      item.documentation = new vscode.MarkdownString(op.description);
      // If user already typed #, replace from that position
      if (hashMatch) {
        item.filterText = `#${op.name}`;
      }
      return item;
    });
  }

  private getDirectiveCompletions(): vscode.CompletionItem[] {
    return DIRECTIVES.map((dir) => {
      const item = new vscode.CompletionItem(
        dir.label,
        vscode.CompletionItemKind.Keyword
      );
      item.insertText = new vscode.SnippetString(dir.snippet);
      item.documentation = new vscode.MarkdownString(dir.description);
      return item;
    });
  }

  private getContextCompletion(): vscode.CompletionItem[] {
    const item = new vscode.CompletionItem(
      "#context",
      vscode.CompletionItemKind.Function
    );
    item.insertText = new vscode.SnippetString("#context(${1:path})");
    item.detail = "Context reference";
    item.documentation = new vscode.MarkdownString(
      "Reference a file or image from Context Store"
    );
    return [item];
  }
}
