import * as vscode from "vscode";

const KNOWN_OPERATORS = [
  "equals",
  "contains",
  "matches",
  "in",
  "gt",
  "gte",
  "lt",
  "lte",
  "exists",
  "ai_judge",
];

interface BlockInfo {
  type: "IF" | "SECTION";
  line: number;
  col: number;
}

export function createDiagnosticCollection(): vscode.DiagnosticCollection {
  return vscode.languages.createDiagnosticCollection("echo");
}

export function updateDiagnostics(
  document: vscode.TextDocument,
  collection: vscode.DiagnosticCollection
): void {
  if (document.languageId !== "echo") {
    return;
  }

  const diagnostics: vscode.Diagnostic[] = [];
  const text = document.getText();
  const lines = text.split("\n");

  checkUnclosedBlocks(lines, diagnostics);
  checkUnknownOperators(lines, diagnostics);
  checkUndefinedVariables(lines, diagnostics);
  checkUnusedSections(lines, diagnostics);

  collection.set(document.uri, diagnostics);
}

function checkUnclosedBlocks(
  lines: string[],
  diagnostics: vscode.Diagnostic[]
): void {
  const blockStack: BlockInfo[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Match opening IF blocks (but not ELSE IF)
    const ifMatches = line.matchAll(/\[#IF\b/g);
    for (const match of ifMatches) {
      blockStack.push({ type: "IF", line: i, col: match.index! });
    }

    // Match opening SECTION blocks
    const sectionMatches = line.matchAll(/\[#SECTION\b/g);
    for (const match of sectionMatches) {
      blockStack.push({ type: "SECTION", line: i, col: match.index! });
    }

    // Match END IF
    const endIfMatches = line.matchAll(/\[END\s+IF\]/g);
    for (const _ of endIfMatches) {
      const lastIf = findLastBlock(blockStack, "IF");
      if (lastIf !== -1) {
        blockStack.splice(lastIf, 1);
      } else {
        const range = new vscode.Range(i, 0, i, line.length);
        diagnostics.push(
          new vscode.Diagnostic(
            range,
            "Unexpected [END IF] without matching [#IF]",
            vscode.DiagnosticSeverity.Error
          )
        );
      }
    }

    // Match END SECTION
    const endSectionMatches = line.matchAll(/\[END\s+SECTION\]/g);
    for (const _ of endSectionMatches) {
      const lastSection = findLastBlock(blockStack, "SECTION");
      if (lastSection !== -1) {
        blockStack.splice(lastSection, 1);
      } else {
        const range = new vscode.Range(i, 0, i, line.length);
        diagnostics.push(
          new vscode.Diagnostic(
            range,
            "Unexpected [END SECTION] without matching [#SECTION]",
            vscode.DiagnosticSeverity.Error
          )
        );
      }
    }
  }

  // Report unclosed blocks
  for (const block of blockStack) {
    const line = lines[block.line];
    const range = new vscode.Range(
      block.line,
      block.col,
      block.line,
      line.length
    );
    diagnostics.push(
      new vscode.Diagnostic(
        range,
        `Unclosed [#${block.type}] block starting here`,
        vscode.DiagnosticSeverity.Error
      )
    );
  }
}

function findLastBlock(stack: BlockInfo[], type: "IF" | "SECTION"): number {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].type === type) {
      return i;
    }
  }
  return -1;
}

function checkUnknownOperators(
  lines: string[],
  diagnostics: vscode.Diagnostic[]
): void {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Match #operator patterns (but not inside comments)
    if (isInComment(lines, i)) continue;

    const matches = line.matchAll(/#([a-zA-Z_][a-zA-Z0-9_]*)(?:\(|(?=\s|\]))/g);
    for (const match of matches) {
      const operatorName = match[1];
      // Skip directives (IF, SECTION, IMPORT, INCLUDE, context) and comments
      if (
        ["IF", "SECTION", "IMPORT", "INCLUDE", "ELSE"].includes(operatorName)
      ) {
        continue;
      }
      if (operatorName === "context") {
        continue;
      }
      // Skip comment markers
      if (operatorName === "--" || match[0].startsWith("#--")) {
        continue;
      }

      if (!KNOWN_OPERATORS.includes(operatorName)) {
        const col = match.index!;
        const range = new vscode.Range(
          i,
          col,
          i,
          col + match[0].length
        );
        diagnostics.push(
          new vscode.Diagnostic(
            range,
            `Unknown operator: #${operatorName}. Known operators: ${KNOWN_OPERATORS.join(", ")}`,
            vscode.DiagnosticSeverity.Error
          )
        );
      }
    }
  }
}

function isInComment(lines: string[], lineIndex: number): boolean {
  // Simple check: see if this line is inside a block comment
  let inComment = false;
  for (let i = 0; i <= lineIndex; i++) {
    const line = lines[i];
    let pos = 0;
    while (pos < line.length) {
      if (!inComment) {
        const openIdx = line.indexOf("[#--", pos);
        if (openIdx !== -1) {
          inComment = true;
          pos = openIdx + 4;
        } else {
          break;
        }
      } else {
        const closeIdx = line.indexOf("--]", pos);
        if (closeIdx !== -1) {
          inComment = false;
          pos = closeIdx + 3;
        } else {
          break;
        }
      }
    }
  }
  return inComment;
}

function checkUndefinedVariables(
  lines: string[],
  diagnostics: vscode.Diagnostic[]
): void {
  // We can't know runtime variables, so we just warn about empty variable refs
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isInComment(lines, i)) continue;

    const matches = line.matchAll(/\{\{\s*\}\}/g);
    for (const match of matches) {
      const col = match.index!;
      const range = new vscode.Range(i, col, i, col + match[0].length);
      diagnostics.push(
        new vscode.Diagnostic(
          range,
          "Empty variable reference: {{ }} must contain a variable name",
          vscode.DiagnosticSeverity.Error
        )
      );
    }
  }
}

function checkUnusedSections(
  lines: string[],
  diagnostics: vscode.Diagnostic[]
): void {
  const fullText = lines.join("\n");

  // Find all section definitions
  const sectionDefs: { name: string; line: number; col: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(/\[#SECTION\s+name="([^"]+)"\]/);
    if (match) {
      sectionDefs.push({
        name: match[1],
        line: i,
        col: match.index!,
      });
    }
  }

  // Find all includes
  const includes = new Set<string>();
  const includeRegex = /\[#INCLUDE\s+([a-zA-Z_][a-zA-Z0-9_]*)\]/g;
  let includeMatch;
  while ((includeMatch = includeRegex.exec(fullText)) !== null) {
    includes.add(includeMatch[1]);
  }

  // Warn about unused sections
  for (const section of sectionDefs) {
    if (!includes.has(section.name)) {
      const line = lines[section.line];
      const range = new vscode.Range(
        section.line,
        section.col,
        section.line,
        section.col + line.length - section.col
      );
      diagnostics.push(
        new vscode.Diagnostic(
          range,
          `Section '${section.name}' is defined but never included`,
          vscode.DiagnosticSeverity.Warning
        )
      );
    }
  }
}
