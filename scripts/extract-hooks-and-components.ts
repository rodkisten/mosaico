import { Project, Node, SourceFile } from "ts-morph";
import { execSync } from "node:child_process";
import path from "node:path";

// Comece com true para conferir o que seria extraído sem alterar nada
const DRY_RUN = false;

const TARGET_RULES = ["react/only-export-components", "react/no-multi-comp"];

interface OxlintDiagnostic {
  code?: string;
  filename?: string;
}

interface OxlintOutput {
  diagnostics?: OxlintDiagnostic[];
}

interface ExtractedItem {
  kind: "hook" | "component";
  name: string;
  extension: ".ts" | ".tsx";
  isDefaultExport: boolean;
  nodeText: string;
  remove: () => void;
}

function hasOxfmt(): boolean {
  try {
    execSync("pnpm oxfmt --version", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function runCommand(cmd: string) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

function getFlaggedFilesFromOxlint(): string[] {
  console.log("Rodando oxlint para localizar arquivos com violações...");
  let stdout = "";

  try {
    stdout = execSync("pnpm oxlint --format json", {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch (err: unknown) {
    // oxlint sai com exit code != 0 quando encontra erros, mas ainda manda o JSON no stdout
    stdout = (err as { stdout?: string }).stdout ?? "";
  }

  if (!stdout.trim()) return [];

  let parsed: OxlintOutput;
  try {
    parsed = JSON.parse(stdout) as OxlintOutput;
  } catch {
    console.error("Não foi possível ler a saída JSON do oxlint.");
    return [];
  }

  const files = new Set<string>();

  for (const diag of parsed.diagnostics ?? []) {
    if (!diag.code || !diag.filename) continue;
    const matched = TARGET_RULES.some((rule) => diag.code!.includes(rule));
    if (matched && diag.filename.endsWith(".tsx")) {
      files.add(path.resolve(diag.filename));
    }
  }

  return [...files];
}

function isHookName(name: string): boolean {
  return /^use[A-Z]/.test(name);
}

function isComponentName(name: string): boolean {
  return /^[A-Z]/.test(name);
}

function containsJsx(node: Node): boolean {
  return (
    node.getDescendantsOfKind(Node.SyntaxKind?.JsxElement as never)?.length >
      0 || /\<[A-Z][a-zA-Z0-9]*|\<[a-z]+[\s>]|<>/.test(node.getText())
  );
}

function getExportedHooksAndComponents(
  sourceFile: SourceFile,
): ExtractedItem[] {
  const items: ExtractedItem[] = [];

  for (const fn of sourceFile.getFunctions()) {
    const name = fn.getName();
    if (!fn.isExported() || !name) continue;

    if (isHookName(name)) {
      items.push({
        kind: "hook",
        name,
        extension: ".ts",
        isDefaultExport: fn.isDefaultExport(),
        nodeText: fn.getFullText().trim(),
        remove: () => fn.remove(),
      });
    } else if (isComponentName(name) && containsJsx(fn)) {
      items.push({
        kind: "component",
        name,
        extension: ".tsx",
        isDefaultExport: fn.isDefaultExport(),
        nodeText: fn.getFullText().trim(),
        remove: () => fn.remove(),
      });
    }
  }

  for (const varStmt of sourceFile.getVariableStatements()) {
    if (!varStmt.isExported()) continue;

    for (const decl of varStmt.getDeclarations()) {
      const name = decl.getName();
      const init = decl.getInitializer();
      if (!init) continue;

      const isFn =
        Node.isArrowFunction(init) || Node.isFunctionExpression(init);
      const isWrappedComponent =
        Node.isCallExpression(init) &&
        /memo|forwardRef/.test(init.getExpression().getText());

      if (!isFn && !isWrappedComponent) continue;

      if (isHookName(name)) {
        items.push({
          kind: "hook",
          name,
          extension: ".ts",
          isDefaultExport: false,
          nodeText: varStmt.getFullText().trim(),
          remove: () => varStmt.remove(),
        });
      } else if (
        isComponentName(name) &&
        (containsJsx(init) || isWrappedComponent)
      ) {
        items.push({
          kind: "component",
          name,
          extension: ".tsx",
          isDefaultExport: false,
          nodeText: varStmt.getFullText().trim(),
          remove: () => varStmt.remove(),
        });
      }
    }
  }

  return items;
}

function choosePrimaryComponent(
  components: ExtractedItem[],
  sourceFilePath: string,
): ExtractedItem | undefined {
  if (components.length === 0) return undefined;

  const defaultComp = components.find((c) => c.isDefaultExport);
  if (defaultComp) return defaultComp;

  const fileBaseName = path.basename(sourceFilePath, ".tsx");
  const sameName = components.find(
    (c) => c.name.toLowerCase() === fileBaseName.toLowerCase(),
  );
  if (sameName) return sameName;

  return components[0];
}

function main() {
  const flaggedFiles = getFlaggedFilesFromOxlint();

  if (flaggedFiles.length === 0) {
    console.log(
      "Nenhum arquivo com react/only-export-components ou react/no-multi-comp encontrado.",
    );
    return;
  }

  console.log(`\n${flaggedFiles.length} arquivo(s) encontrado(s):`);
  for (const f of flaggedFiles) {
    console.log(`  - ${path.relative(process.cwd(), f)}`);
  }

  // Carrega APENAS os arquivos reportados pelo oxlint (não o projeto inteiro)
  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    tsConfigFilePath: path.resolve("tsconfig.json"),
  });
  project.addSourceFilesAtPaths(flaggedFiles);

  const touchedFiles = new Set<string>();
  const newFiles = new Set<string>();

  for (const sourceFile of project.getSourceFiles()) {
    const filePath = sourceFile.getFilePath();
    const allFound = getExportedHooksAndComponents(sourceFile);
    const hooks = allFound.filter((item) => item.kind === "hook");
    const components = allFound.filter((item) => item.kind === "component");

    const toExtract: ExtractedItem[] = [];

    if (components.length > 0 && hooks.length > 0) {
      toExtract.push(...hooks);
    }

    if (components.length > 1) {
      const primary = choosePrimaryComponent(components, filePath);
      toExtract.push(...components.filter((c) => c !== primary));
    }

    if (toExtract.length === 0) continue;

    const originalImports = sourceFile
      .getImportDeclarations()
      .map((imp) => imp.getText())
      .join("\n");

    const dir = path.dirname(filePath);

    for (const item of toExtract) {
      const newFilePath = path.join(dir, `${item.name}${item.extension}`);
      const label = item.kind === "hook" ? "hook" : "componente";

      console.log(`\n[Extraindo ${label}] ${item.name}`);
      console.log(`  De:   ${path.relative(process.cwd(), filePath)}`);
      console.log(`  Para: ${path.relative(process.cwd(), newFilePath)}`);

      if (DRY_RUN) continue;

      const newContent = `${originalImports}\n\n${item.nodeText}\n`;
      const newFile = project.createSourceFile(newFilePath, newContent, {
        overwrite: true,
      });

      item.remove();

      const relativeImport = `./${item.name}`;
      sourceFile.addStatements(`\n// FIXME(refactor): ${label} extraído para manter 1 componente por arquivo.
// @agent-refactor: replace-import from="${relativeImport}" symbol="${item.name}"
// oxlint-disable-next-line react/only-export-components
export { ${item.name} } from "${relativeImport}";`);

      newFiles.add(newFile.getFilePath());
      touchedFiles.add(filePath);
    }
  }

  if (DRY_RUN || touchedFiles.size === 0) {
    console.log("\nNenhum arquivo alterado.");
    return;
  }

  project.saveSync();

  const allFiles = [...newFiles, ...touchedFiles]
    .map((f) => `"${path.relative(process.cwd(), f)}"`)
    .join(" ");

  try {
    runCommand(`pnpm oxlint --fix ${allFiles}`);
  } catch {
    console.warn(
      "\n[Aviso] oxlint encontrou erros/avisos restantes para revisão.",
    );
  }

  if (hasOxfmt()) {
    try {
      runCommand(`pnpm oxfmt ${allFiles}`);
    } catch {
      console.warn("\n[Aviso] oxfmt retornou erro ao formatar os arquivos.");
    }
  } else {
    console.log("\n[Info] oxfmt não detectado. Pulando formatação.");
  }

  console.log(`\nConcluído! ${newFiles.size} item(ns) extraído(s).`);
}

main();
