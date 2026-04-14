import { html2template } from '../src/html2template.js';

describe('html2template tests', () => {
  it('should convert simple text HTML to a pdfme template', async () => {
    const html = `
      <html><body>
        <p style="font-size: 24px; color: #333333;">Hello World</p>
      </body></html>
    `;
    const result = await html2template(html);

    expect(result.template).toBeDefined();
    expect(result.template.schemas).toHaveLength(1);
    expect(result.template.schemas[0].length).toBeGreaterThanOrEqual(1);

    const textSchema = result.template.schemas[0].find(
      (s: Record<string, unknown>) => s.type === 'text' && (s.content as string).includes('Hello World'),
    );
    expect(textSchema).toBeDefined();
    expect(textSchema!.fontColor).toBe('#333333');
  }, 30000);

  it('should set basePdf to A4 by default', async () => {
    const html = '<html><body><p>Test</p></body></html>';
    const result = await html2template(html);

    const basePdf = result.template.basePdf as {
      width: number;
      height: number;
      padding: number[];
    };
    expect(basePdf.width).toBe(210);
    expect(basePdf.height).toBe(297);
  }, 30000);

  it('should support custom page size', async () => {
    const html = '<html><body><p>Test</p></body></html>';
    const result = await html2template(html, {
      pageSize: { width: 148, height: 210 }, // A5
    });

    const basePdf = result.template.basePdf as { width: number; height: number };
    expect(basePdf.width).toBe(148);
    expect(basePdf.height).toBe(210);
  }, 30000);

  it('should detect and extract images', async () => {
    const html = `
      <html><body>
        <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" width="100" height="100" />
      </body></html>
    `;
    const result = await html2template(html);

    const imageSchema = result.template.schemas[0].find(
      (s: Record<string, unknown>) => s.type === 'image',
    );
    expect(imageSchema).toBeDefined();
    expect((imageSchema as Record<string, unknown>).content).toContain('data:image/png;base64,');
  }, 30000);

  it('should detect checkboxes by class', async () => {
    const html = `
      <html><body>
        <div class="checkbox-box" style="width: 18px; height: 18px; border: 1px solid black;"></div>
      </body></html>
    `;
    const result = await html2template(html);

    const checkboxSchema = result.template.schemas[0].find(
      (s: Record<string, unknown>) => s.type === 'checkbox',
    );
    expect(checkboxSchema).toBeDefined();
  }, 30000);

  it('should detect field-input as editable text', async () => {
    const html = `
      <html><body>
        <div class="field-input" style="width: 200px; height: 20px; border-bottom: 1px dotted #000;"></div>
      </body></html>
    `;
    const result = await html2template(html);

    const fieldSchema = result.template.schemas[0].find(
      (s: Record<string, unknown>) => s.type === 'text' && s.readOnly === false,
    );
    expect(fieldSchema).toBeDefined();
  }, 30000);

  it('should substitute variables in text content', async () => {
    const html = `
      <html><body>
        <p>Bonjour Dupont, du 01/01/2025 au 31/12/2025</p>
      </body></html>
    `;
    const result = await html2template(html, {
      variables: {
        Nom: 'Dupont',
        DateDebut: '01/01/2025',
        DateFin: '31/12/2025',
      },
    });

    expect(result.variables).toContain('Nom');
    expect(result.variables).toContain('DateDebut');
    expect(result.variables).toContain('DateFin');

    const textSchema = result.template.schemas[0].find(
      (s: Record<string, unknown>) =>
        s.type === 'multiVariableText' || (s.type === 'text' && typeof s.content === 'string' && (s.content as string).includes('{Nom}')),
    );
    expect(textSchema).toBeDefined();
  }, 30000);

  it('should inject additional CSS', async () => {
    const html = `
      <html><body>
        <p id="styled">Styled text</p>
      </body></html>
    `;
    const result = await html2template(html, {
      css: ['#styled { color: #ff0000; font-size: 32px; }'],
    });

    const textSchema = result.template.schemas[0].find(
      (s: Record<string, unknown>) => s.type === 'text' && (s.content as string).includes('Styled'),
    );
    expect(textSchema).toBeDefined();
    expect((textSchema as Record<string, unknown>).fontColor).toBe('#ff0000');
  }, 30000);

  it('should handle multi-page content', async () => {
    // Generate content taller than A4
    const items = Array.from({ length: 100 }, (_, i) => `<p style="margin: 10px 0;">Line ${i + 1}</p>`);
    const html = `<html><body>${items.join('')}</body></html>`;
    const result = await html2template(html);

    expect(result.template.schemas.length).toBeGreaterThan(1);
  }, 30000);

  it('should produce a valid template structure', async () => {
    const html = `
      <html><body>
        <h1 style="font-size: 24px;">Title</h1>
        <p>Some description text</p>
        <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" width="50" height="50" />
      </body></html>
    `;
    const result = await html2template(html);

    // Verify structure
    expect(result.template.basePdf).toBeDefined();
    expect(result.template.schemas).toBeDefined();
    expect(Array.isArray(result.template.schemas)).toBe(true);

    // Each schema should have required fields
    for (const page of result.template.schemas) {
      for (const schema of page) {
        const s = schema as Record<string, unknown>;
        expect(s.type).toBeDefined();
        expect(s.position).toBeDefined();
        expect(s.width).toBeDefined();
        expect(s.height).toBeDefined();
        expect(s.name).toBeDefined();
        expect(typeof (s.position as { x: number }).x).toBe('number');
        expect(typeof (s.position as { y: number }).y).toBe('number');
      }
    }
  }, 30000);
});
