import { px2mm } from '@pdfme/common';
import type { Template } from '@pdfme/common';
import type {
  Html2TemplateOptions,
  Html2TemplateResult,
  RawElement,
  SchemaType,
} from './html2template-types.js';

const DEFAULT_PAGE_SIZE = { width: 210, height: 297 };
const DEFAULT_PADDING: [number, number, number, number] = [10, 10, 10, 10];
const PX_PER_MM = 3.7795275591; // 96dpi

/**
 * DOM walker function serialized and executed inside page.evaluate().
 * Returns a flat array of visible leaf elements with their properties.
 */
function domWalker(): RawElement[] {
  const results: RawElement[] = [];

  const TERMINAL_TAGS = new Set(['IMG', 'SVG', 'TABLE', 'INPUT', 'HR', 'CANVAS']);

  function getDirectTextContent(el: Element): string {
    let text = '';
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent || '';
      }
    }
    return text.trim();
  }

  /**
   * Check if an element has visible **block-level** children.
   * Inline elements (span, strong, em, sup, sub, a, b, i, small, label)
   * are NOT counted — they are part of the parent's text flow.
   * This ensures that `<div>Nom <span>*</span> :</div>` is treated as a leaf.
   */
  function hasVisibleBlockChildren(el: Element): boolean {
    const INLINE_TAGS = new Set([
      'SPAN', 'STRONG', 'EM', 'B', 'I', 'A', 'SUP', 'SUB',
      'SMALL', 'LABEL', 'ABBR', 'CITE', 'CODE', 'U', 'S', 'BR',
    ]);
    for (const child of el.children) {
      if (INLINE_TAGS.has(child.tagName)) continue;
      const style = window.getComputedStyle(child);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      // Also skip elements that are CSS inline/inline-block
      if (style.display === 'inline' || style.display === 'inline-block') continue;
      const rect = child.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return true;
    }
    return false;
  }

  function extractTable(table: HTMLTableElement): { head: string[]; body: string[][] } {
    const head: string[] = [];
    const body: string[][] = [];
    const headerRow = table.querySelector('thead tr') || table.querySelector('tr');
    if (headerRow) {
      for (const cell of headerRow.querySelectorAll('th, td')) {
        head.push((cell.textContent || '').trim());
      }
    }
    const rows = table.querySelectorAll('tbody tr');
    for (const row of rows) {
      const cells: string[] = [];
      for (const cell of row.querySelectorAll('td')) {
        cells.push((cell.textContent || '').trim());
      }
      if (cells.length > 0) body.push(cells);
    }
    return { head, body };
  }

  function walk(el: Element): void {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const tag = el.tagName;
    const classes = Array.from(el.classList);

    const extractStyle = () => ({
      fontSize: style.fontSize,
      fontFamily: style.fontFamily,
      color: style.color,
      backgroundColor: style.backgroundColor,
      borderBottomWidth: style.borderBottomWidth,
      borderBottomStyle: style.borderBottomStyle,
      borderBottomColor: style.borderBottomColor,
      borderWidth: style.borderWidth,
      borderStyle: style.borderStyle,
      borderColor: style.borderColor,
      textAlign: style.textAlign,
      display: style.display,
      visibility: style.visibility,
      opacity: style.opacity,
    });

    // Terminal elements — extract and don't recurse
    if (TERMINAL_TAGS.has(tag)) {
      const raw: RawElement = {
        tag,
        classes,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        style: extractStyle(),
        textContent: (el.textContent || '').trim(),
        isLeaf: true,
      };
      if (tag === 'IMG') raw.src = (el as HTMLImageElement).src;
      if (tag === 'SVG') raw.svgContent = el.outerHTML;
      if (tag === 'INPUT') raw.inputType = (el as HTMLInputElement).type;
      if (tag === 'TABLE') raw.tableData = extractTable(el as HTMLTableElement);
      results.push(raw);
      return;
    }

    // Checkbox heuristic
    if (classes.includes('checkbox-box')) {
      results.push({
        tag,
        classes,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        style: extractStyle(),
        textContent: '',
        isLeaf: true,
      });
      return;
    }

    // Field-input heuristic (empty editable field with dotted underline)
    // Emit two elements: a line at the bottom (dotted underline) + an editable text field
    if (classes.includes('field-input')) {
      const s = extractStyle();
      // Line at the bottom of the field
      results.push({
        tag: 'HR',
        classes: ['field-input-line'],
        rect: { x: rect.x, y: rect.y + rect.height - 1, width: rect.width, height: 1 },
        style: s,
        textContent: '',
        isLeaf: true,
      });
      // Editable text field overlay
      results.push({
        tag,
        classes,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        style: s,
        textContent: '',
        isLeaf: true,
      });
      return;
    }

    // Leaf text node — has text but no visible child elements
    const directText = getDirectTextContent(el);
    const isLeaf = !hasVisibleBlockChildren(el);

    if (isLeaf && directText) {
      results.push({
        tag,
        classes,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        style: extractStyle(),
        textContent: (el.textContent || '').trim(),
        isLeaf: true,
      });
      return;
    }

    // Container with background/border — extract as rectangle, then recurse
    const bg = style.backgroundColor;
    const hasBackground = bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
    const hasBorder = parseFloat(style.borderWidth) > 0 && style.borderStyle !== 'none';

    if (hasBackground || hasBorder) {
      // Only add as rectangle if it's meaningful (not the body/html or tiny)
      if (tag !== 'HTML' && tag !== 'BODY' && rect.width > 5 && rect.height > 5) {
        results.push({
          tag,
          classes,
          rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          style: extractStyle(),
          textContent: '',
          isLeaf: false,
        });
      }
    }

    // Recurse into children
    for (const child of el.children) {
      walk(child);
    }
  }

  walk(document.body);
  return results;
}

/**
 * Classify a raw element into a pdfme schema type.
 */
function classifyElement(raw: RawElement): SchemaType | null {
  if (raw.tag === 'IMG') return 'image';
  if (raw.tag === 'SVG') return 'svg';
  if (raw.tag === 'TABLE') return 'table';
  if (raw.tag === 'INPUT' && raw.inputType === 'checkbox') return 'checkbox';
  if (raw.classes.includes('checkbox-box')) return 'checkbox';
  if (raw.tag === 'HR') return 'line';
  if (raw.classes.includes('field-input')) return 'text';

  // Line heuristic: thin element with border
  if (raw.rect.height <= 3 && parseFloat(raw.style.borderBottomWidth) > 0) return 'line';

  // Rectangle: non-leaf with background/border, no text
  if (!raw.isLeaf && !raw.textContent) return 'rectangle';

  // Text: has text content
  if (raw.textContent) return 'text';

  return null;
}

/**
 * Parse CSS color string (rgb/rgba/hex) to hex color.
 */
function cssColorToHex(color: string): string {
  if (!color || color === 'transparent' || color === 'rgba(0, 0, 0, 0)') return '';
  if (color.startsWith('#')) return color;
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return '#000000';
  const r = parseInt(match[1]).toString(16).padStart(2, '0');
  const g = parseInt(match[2]).toString(16).padStart(2, '0');
  const b = parseInt(match[3]).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

/**
 * Parse font size from CSS value (e.g., "16px") to pt.
 */
function cssFontSizeToPt(fontSize: string): number {
  const px = parseFloat(fontSize);
  if (isNaN(px)) return 11;
  // 1pt = 1.333px
  return Math.round(px / 1.333);
}

/**
 * Apply variable substitution to text content.
 * Replaces resolved values with {variableName} placeholders.
 */
function substituteVariables(
  text: string,
  variables: Record<string, string>,
): { content: string; foundVars: string[] } {
  const foundVars: string[] = [];
  let result = text;

  // Sort by value length descending to avoid partial matches
  const entries = Object.entries(variables).sort((a, b) => b[1].length - a[1].length);

  for (const [name, value] of entries) {
    if (value && result.includes(value)) {
      result = result.split(value).join(`{${name}}`);
      foundVars.push(name);
    }
  }

  return { content: result, foundVars };
}

/**
 * Build a pdfme schema from a classified raw element.
 */
function buildSchema(
  raw: RawElement,
  type: SchemaType,
  position: { x: number; y: number },
  width: number,
  height: number,
  variables?: Record<string, string>,
): { schema: Record<string, unknown>; foundVars: string[] } {
  const foundVars: string[] = [];

  const base: Record<string, unknown> = {
    type,
    position: { x: Math.max(0, position.x), y: Math.max(0, position.y) },
    width: Math.max(1, width),
    height: Math.max(1, height),
    name: '',
  };

  switch (type) {
    case 'text': {
      let content = raw.textContent;
      if (variables) {
        const sub = substituteVariables(content, variables);
        content = sub.content;
        foundVars.push(...sub.foundVars);
      }

      let isEditable = raw.classes.includes('field-input');

      // Check if multiVariableText
      if (foundVars.length > 1) {
        base.type = 'multiVariableText';
        base.text = content;
        base.variables = [...foundVars];
        // Content for multiVariableText is JSON of variable defaults
        const defaults: Record<string, string> = {};
        for (const v of foundVars) {
          defaults[v] = variables?.[v] || '';
        }
        base.content = JSON.stringify(defaults);
        // multiVariableText must not be readOnly (pdfme uses content as input)
        isEditable = true;
      } else {
        base.content = content;
      }

      base.fontSize = cssFontSizeToPt(raw.style.fontSize);
      base.fontColor = cssColorToHex(raw.style.color) || '#000000';
      base.alignment = raw.style.textAlign === 'center' ? 'center'
        : raw.style.textAlign === 'right' ? 'right'
        : 'left';
      base.verticalAlignment = 'top';
      base.lineHeight = 1;
      base.characterSpacing = 0;
      base.fontName = '';
      base.readOnly = !isEditable;

      const bg = cssColorToHex(raw.style.backgroundColor);
      if (bg) base.backgroundColor = bg;
      break;
    }

    case 'image': {
      base.content = raw.src || '';
      break;
    }

    case 'svg': {
      base.content = raw.svgContent || '';
      base.readOnly = true;
      break;
    }

    case 'checkbox': {
      base.content = '';
      break;
    }

    case 'table': {
      if (raw.tableData) {
        base.head = raw.tableData.head;
        base.content = JSON.stringify(raw.tableData.body);
        base.showHead = raw.tableData.head.length > 0;
        const colCount = raw.tableData.head.length || 1;
        base.headWidthPercentages = Array(colCount).fill(100 / colCount);
        base.tableStyles = { borderWidth: 0.1, borderColor: '#000000' };
        base.headStyles = {
          fontName: '',
          fontSize: cssFontSizeToPt(raw.style.fontSize),
          characterSpacing: 0,
          alignment: 'center',
          verticalAlignment: 'middle',
          lineHeight: 1,
          fontColor: '#000000',
          borderColor: '#000000',
          backgroundColor: '#eeeeee',
          borderWidth: { top: 0.1, right: 0, bottom: 0.1, left: 0 },
          padding: { top: 5, right: 5, bottom: 5, left: 5 },
        };
        base.bodyStyles = {
          fontName: '',
          fontSize: cssFontSizeToPt(raw.style.fontSize),
          characterSpacing: 0,
          alignment: 'center',
          verticalAlignment: 'middle',
          lineHeight: 1,
          fontColor: '#000000',
          borderColor: '#000000',
          backgroundColor: '',
          alternateBackgroundColor: '',
          borderWidth: { top: 0.1, right: 0, bottom: 0.1, left: 0 },
          padding: { top: 5, right: 5, bottom: 5, left: 5 },
        };
        base.columnStyles = {};
      }
      break;
    }

    case 'line': {
      base.color = cssColorToHex(raw.style.borderBottomColor) || '#000000';
      base.readOnly = true;
      base.content = '';
      // Lines are very thin
      base.height = 0.1;
      break;
    }

    case 'rectangle': {
      base.color = cssColorToHex(raw.style.backgroundColor) || '';
      base.borderColor = cssColorToHex(raw.style.borderColor) || '#000000';
      base.borderWidth = Math.max(0.1, px2mm(parseFloat(raw.style.borderWidth) || 0));
      base.readOnly = true;
      base.content = '';
      break;
    }
  }

  return { schema: base, foundVars };
}

/**
 * Convert an HTML string (compiled, with CSS resolved) to a pdfme Template.
 * Requires Puppeteer (Node.js only).
 */
export async function html2template(
  html: string,
  options: Html2TemplateOptions = {},
): Promise<Html2TemplateResult> {
  const pageSize = options.pageSize || DEFAULT_PAGE_SIZE;
  const padding = options.padding || DEFAULT_PADDING;
  const variables = options.variables;

  // Dynamic import of puppeteer
  let puppeteer: typeof import('puppeteer');
  try {
    puppeteer = await import('puppeteer');
  } catch {
    throw new Error(
      '[@pdfme/converter] html2template requires puppeteer. Install it: npm install puppeteer',
    );
  }

  const viewportWidth = Math.round(pageSize.width * PX_PER_MM);
  const viewportHeight = Math.round(pageSize.height * PX_PER_MM);

  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: viewportWidth, height: viewportHeight });

    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30000 });

    // Inject additional CSS if provided
    if (options.css) {
      for (const css of options.css) {
        await page.addStyleTag({ content: css });
      }
    }

    // Extract elements from the DOM
    const rawElements: RawElement[] = await page.evaluate(domWalker);

    // Get total page height for pagination
    const totalHeight: number = await page.evaluate(() => document.body.scrollHeight);

    // Classify and build schemas, split into pages
    const pageHeightPx = viewportHeight;
    const pageCount = Math.max(1, Math.ceil(totalHeight / pageHeightPx));
    const pages: Record<string, unknown>[][] = Array.from({ length: pageCount }, () => []);
    const allFoundVars: Set<string> = new Set();

    let schemaIndex = 0;

    for (const raw of rawElements) {
      const type = classifyElement(raw);
      if (!type) continue;

      // Determine which page this element belongs to
      const centerY = raw.rect.y + raw.rect.height / 2;
      const pageIndex = Math.min(Math.floor(centerY / pageHeightPx), pageCount - 1);

      // Convert px to mm, relative to page
      const yOnPage = raw.rect.y - pageIndex * pageHeightPx;
      const xMm = px2mm(raw.rect.x) - padding[3];
      const yMm = px2mm(yOnPage) - padding[0];
      const widthMm = px2mm(raw.rect.width);
      const heightMm = px2mm(raw.rect.height);

      const { schema, foundVars } = buildSchema(
        raw,
        type,
        { x: xMm, y: yMm },
        widthMm,
        heightMm,
        variables,
      );

      // Generate a name
      schema.name = `${type}_${schemaIndex++}`;

      for (const v of foundVars) allFoundVars.add(v);

      pages[pageIndex].push(schema);
    }

    // Filter out empty pages at the end
    while (pages.length > 1 && pages[pages.length - 1].length === 0) {
      pages.pop();
    }

    const template: Template = {
      schemas: pages as Template['schemas'],
      basePdf: {
        width: pageSize.width,
        height: pageSize.height,
        padding,
      },
    };

    return {
      template,
      variables: Array.from(allFoundVars),
    };
  } finally {
    await browser.close();
  }
}
