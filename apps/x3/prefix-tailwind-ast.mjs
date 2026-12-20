// prefix-tailwind-ast.mjs
import ts from "typescript";

const PREFIX = "xthree:";
const CLASS_FNS = new Set(["cn", "clsx", "twMerge", "cva"]);

export function prefixClassString(raw) {
  return raw
    .split(/(\s+)/)
    .map((part) => {
      if (!part.trim() || part.startsWith(PREFIX)) return part;
      // No Tailwind v4, o prefixo sempre vem antes das variantes (ex: xthree:hover:bg-red-500)
      return `${PREFIX}${part}`;
    })
    .join("");
}

export function transformTailwindPrefixes(code, fileName) {
  const sourceFile = ts.createSourceFile(
    fileName,
    code,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  const edits = [];

  function recordStringEdit(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const next = prefixClassString(node.text);
      if (next !== node.text) {
        const quote = node.getText(sourceFile)[0];
        edits.push({
          start: node.getStart(sourceFile),
          end: node.getEnd(),
          text: `${quote}${next}${quote}`,
        });
      }
    } else if (ts.isTemplateExpression(node)) {
      // Cabeçalho: `text-sm ${...}`
      const headText = node.head.text;
      const nextHead = prefixClassString(headText);
      if (nextHead !== headText) {
        edits.push({
          start: node.head.getStart(sourceFile) + 1,
          end: node.head.getEnd() - 2,
          text: nextHead,
        });
      }
      // Spans: ${cond ? "a" : "b"} middle
      for (const span of node.templateSpans) {
        visitClassExpression(span.expression);
        const midText = span.literal.text;
        const nextMid = prefixClassString(midText);
        if (nextMid !== midText) {
          const endOffset = ts.isTemplateTail(span.literal) ? 1 : 2;
          edits.push({
            start: span.literal.getStart(sourceFile) + 1,
            end: span.literal.getEnd() - endOffset,
            text: nextMid,
          });
        }
      }
    }
  }

  function visitClassExpression(node) {
    if (!node) return;
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateExpression(node)
    ) {
      recordStringEdit(node);
    } else if (ts.isArrayLiteralExpression(node)) {
      node.elements.forEach(visitClassExpression);
    } else if (ts.isConditionalExpression(node)) {
      visitClassExpression(node.whenTrue);
      visitClassExpression(node.whenFalse);
    } else if (ts.isBinaryExpression(node)) {
      if (
        node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
        node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
        node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
      ) {
        visitClassExpression(node.right);
      }
    } else if (ts.isObjectLiteralExpression(node)) {
      for (const prop of node.properties) {
        if (ts.isPropertyAssignment(prop)) {
          // Ex: { "bg-red-500": isError }
          if (ts.isStringLiteral(prop.name)) {
            recordStringEdit(prop.name);
          }
          // Ex: cva("...", { variants: { size: { sm: "h-8 px-2" } } })
          visitClassExpression(prop.initializer);
        }
      }
    } else if (ts.isCallExpression(node)) {
      node.arguments.forEach(visitClassExpression);
    } else if (ts.isParenthesizedExpression(node)) {
      visitClassExpression(node.expression);
    }
  }

  function visit(node) {
    // 1. Atributo JSX className=...
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText(sourceFile) === "className"
    ) {
      if (node.initializer) {
        if (ts.isStringLiteral(node.initializer)) {
          recordStringEdit(node.initializer);
        } else if (
          ts.isJsxExpression(node.initializer) &&
          node.initializer.expression
        ) {
          visitClassExpression(node.initializer.expression);
        }
      }
      return;
    }

    // 2. Chamadas cn(...), clsx(...), twMerge(...), cva(...)
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      CLASS_FNS.has(node.expression.text)
    ) {
      node.arguments.forEach(visitClassExpression);
      return;
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  if (edits.length === 0) return code;

  // Aplica de trás para frente para não quebrar os índices
  edits.sort((a, b) => b.start - a.start);
  let output = code;
  for (const edit of edits) {
    output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
  }
  return output;
}
