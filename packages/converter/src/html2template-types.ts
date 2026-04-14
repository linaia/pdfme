import type { Template } from '@pdfme/common';

/** Options for the html2template converter */
export interface Html2TemplateOptions {
  /** Page size in mm. Default: { width: 210, height: 297 } (A4) */
  pageSize?: { width: number; height: number };
  /** Page padding in mm [top, right, bottom, left]. Default: [10, 10, 10, 10] */
  padding?: [number, number, number, number];
  /** Additional CSS strings to inject into the page */
  css?: string[];
  /**
   * Map of variable names to their resolved values in the compiled HTML.
   * Used to replace resolved values back to {variableName} placeholders.
   * Example: { Nom: "Dupont", DateDebut: "01/01/2025" }
   */
  variables?: Record<string, string>;
}

/** Result of the html2template conversion */
export interface Html2TemplateResult {
  /** Valid pdfme template */
  template: Template;
  /** Detected variable names */
  variables: string[];
}

/** Raw element extracted from the DOM by page.evaluate() */
export interface RawElement {
  tag: string;
  classes: string[];
  rect: { x: number; y: number; width: number; height: number };
  style: {
    fontSize: string;
    fontFamily: string;
    color: string;
    backgroundColor: string;
    borderBottomWidth: string;
    borderBottomStyle: string;
    borderBottomColor: string;
    borderWidth: string;
    borderStyle: string;
    borderColor: string;
    textAlign: string;
    display: string;
    visibility: string;
    opacity: string;
  };
  textContent: string;
  src?: string;
  svgContent?: string;
  inputType?: string;
  isLeaf: boolean;
  /** For <table> elements: extracted header and body rows */
  tableData?: {
    head: string[];
    body: string[][];
  };
}

/** Recognized pdfme schema types for classification */
export type SchemaType =
  | 'text'
  | 'image'
  | 'svg'
  | 'checkbox'
  | 'table'
  | 'line'
  | 'rectangle';
