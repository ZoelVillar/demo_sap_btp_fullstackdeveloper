// "Supplier invoice management" app (stage 3; spec 6.2, 8.2; ADR-0002): manifest, i18n and UI annotations.
// No browser: the files are read from disk and the CDS model is compiled with the CAP compiler.
// The JavaScript under app/invoices/webapp/ext/ is checked only statically here (references and texts);
// its behaviour was verified in a real browser by the Fiori developer (see the stage 3 report).

import cds from '@sap/cds';
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../fixtures/source-files';

const appDir = path.join(repoRoot, 'app/invoices');
const webapp = path.join(appDir, 'webapp');
const read = (...parts: string[]) => fs.readFileSync(path.join(...parts), 'utf8');

/** Parses a Java-style .properties file: `key=value` lines, `#` comments, blank lines ignored. */
function parseProperties(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) throw new Error(`Malformed properties line: ${line}`);
    const key = trimmed.slice(0, eq).trim();
    if (key in out) throw new Error(`Duplicate key in properties file: ${key}`);
    out[key] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

/** Placeholders of a message ({0}, {1}...), sorted, so that en and es can be compared. */
const placeholders = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort();

const webappEn = parseProperties(read(webapp, 'i18n/i18n.properties'));
const webappEs = parseProperties(read(webapp, 'i18n/i18n_es.properties'));
const annotationsEn = parseProperties(read(appDir, '_i18n/i18n.properties'));
const annotationsEs = parseProperties(read(appDir, '_i18n/i18n_es.properties'));

const manifestText = read(webapp, 'manifest.json');
const manifest = JSON.parse(manifestText);
const fragmentText = read(webapp, 'ext/UploadDialog.fragment.xml');
const extFiles = fs
  .readdirSync(path.join(webapp, 'ext'))
  .filter(f => f.endsWith('.js'))
  .map(f => ({ name: f, source: read(webapp, 'ext', f) }));
const annotationsSource = read(appDir, 'annotations.cds');

/** Every unique match of group 1 of the regex. */
function collect(text: string, regex: RegExp): string[] {
  return [...new Set([...text.matchAll(regex)].map(m => m[1]))];
}

describe('manifest.json', () => {
  it('uses descriptor version 2.0.0', () => {
    expect(manifest._version).toBe('2.0.0');
  });

  it('identifies the app as an application with the expected id', () => {
    expect(manifest['sap.app'].id).toBe('kpmgdemo.invoices');
    expect(manifest['sap.app'].type).toBe('application');
  });

  describe('data source', () => {
    const mainService = manifest['sap.app'].dataSources.mainService;

    it('points mainService at /odata/v4/invoice/ as OData V4', () => {
      expect(mainService.uri).toBe('/odata/v4/invoice/');
      expect(mainService.type).toBe('OData');
      expect(mainService.settings.odataVersion).toBe('4.0');
    });

    it('binds the default model to mainService with server operation mode', () => {
      const model = manifest['sap.ui5'].models[''];
      expect(model.dataSource).toBe('mainService');
      expect(model.settings.operationMode).toBe('Server');
      expect(model.settings.autoExpandSelect).toBe(true);
    });

    it('serves the same path that InvoiceService has in the CDS model (@path: invoice)', async () => {
      const csn = await cds.load(path.join(repoRoot, 'srv/services/invoice-service.cds'));
      const service = csn.definitions?.InvoiceService as unknown as Record<string, unknown>;
      expect(`/odata/v4/${service['@path']}/`).toBe(mainService.uri);
    });
  });

  describe('Work Zone preparation (spec 8.2)', () => {
    const inbound = manifest['sap.app'].crossNavigation.inbounds['SupplierInvoice-manage'];

    it('declares the inbound SupplierInvoice-manage with semantic object and action', () => {
      expect(inbound).toBeDefined();
      expect(inbound.semanticObject).toBe('SupplierInvoice');
      expect(inbound.action).toBe('manage');
    });

    it('titles the tile with i18n references', () => {
      expect(inbound.title).toBe('{{flpTitle}}');
      expect(inbound.subTitle).toBe('{{flpSubtitle}}');
    });

    it('declares the only inbound of the app', () => {
      expect(Object.keys(manifest['sap.app'].crossNavigation.inbounds)).toEqual([
        'SupplierInvoice-manage',
      ]);
    });

    it('has sap.cloud with public: true and a service name', () => {
      expect(manifest['sap.cloud'].public).toBe(true);
      expect(typeof manifest['sap.cloud'].service).toBe('string');
      expect(manifest['sap.cloud'].service.length).toBeGreaterThan(0);
    });
  });

  describe('i18n configuration', () => {
    it('declares the locales "" (English) and "es" for the app and for the model', () => {
      expect(manifest['sap.app'].i18n.supportedLocales).toEqual(['', 'es']);
      expect(manifest['sap.ui5'].models.i18n.settings.supportedLocales).toEqual(['', 'es']);
    });

    it('falls back to the default bundle (English)', () => {
      expect(manifest['sap.app'].i18n.fallbackLocale).toBe('');
      expect(manifest['sap.ui5'].models.i18n.settings.fallbackLocale).toBe('');
    });

    it('points at bundles that exist', () => {
      expect(fs.existsSync(path.join(webapp, manifest['sap.app'].i18n.bundleUrl))).toBe(true);
      expect(fs.existsSync(path.join(webapp, 'i18n/i18n_es.properties'))).toBe(true);
      expect(manifest['sap.ui5'].models.i18n.settings.bundleName).toBe(
        'kpmgdemo.invoices.i18n.i18n',
      );
    });
  });

  describe('Fiori elements pages', () => {
    const targets = manifest['sap.ui5'].routing.targets;

    it('uses the List Report and Object Page templates over /Invoices', () => {
      expect(targets.InvoicesList.name).toBe('sap.fe.templates.ListReport');
      expect(targets.InvoicesObjectPage.name).toBe('sap.fe.templates.ObjectPage');
      expect(targets.InvoicesList.options.settings.contextPath).toBe('/Invoices');
      expect(targets.InvoicesObjectPage.options.settings.contextPath).toBe('/Invoices');
    });

    it('routes every route to an existing target and navigates list to object page', () => {
      for (const route of manifest['sap.ui5'].routing.routes) {
        expect(Object.keys(targets)).toContain(route.target);
      }
      expect(targets.InvoicesList.options.settings.navigation.Invoices.detail.route).toBe(
        'InvoicesObjectPage',
      );
    });

    it('declares a minimum UI5 version', () => {
      expect(manifest['sap.ui5'].dependencies.minUI5Version).toMatch(/^1\.\d+\.\d+$/);
    });

    it('declares the libraries the app uses (sap.fe.templates, sap.m, sap.ui.unified for FileUploader)', () => {
      expect(Object.keys(manifest['sap.ui5'].dependencies.libs)).toEqual(
        expect.arrayContaining(['sap.fe.templates', 'sap.m', 'sap.ui.core', 'sap.ui.unified']),
      );
    });
  });

  describe('custom actions', () => {
    const actions = (target: string, table: string) =>
      manifest['sap.ui5'].routing.targets[target].options.settings.controlConfiguration[table]
        .actions as Record<string, { press: string; text: string }>;
    const all = {
      ...actions('InvoicesList', '@com.sap.vocabularies.UI.v1.LineItem'),
      ...actions('InvoicesObjectPage', 'attachments/@com.sap.vocabularies.UI.v1.LineItem'),
    };
    const actionsModule = extFiles.find(f => f.name === 'InvoiceActions.js')?.source ?? '';
    const exported = new Set(collect(actionsModule, /^\t\t(\w+): (?:async )?function/gm));

    it('declares the three actions: upload invoice, add attachment, delete attachment', () => {
      expect(Object.keys(all).sort()).toEqual([
        'AddAttachment',
        'DeleteAttachment',
        'UploadInvoice',
      ]);
    });

    it.each(Object.entries(all))(
      '%s presses a handler of the InvoiceActions module',
      (_name, action) => {
        const match = /^kpmgdemo\.invoices\.ext\.InvoiceActions\.(\w+)$/.exec(action.press);
        expect(match).not.toBeNull();
        expect(exported.has(match![1])).toBe(true);
      },
    );

    it('maps the namespace kpmgdemo.invoices.ext to webapp/ext/ (module file exists)', () => {
      expect(fs.existsSync(path.join(webapp, 'ext/InvoiceActions.js'))).toBe(true);
    });

    it('finds the 3 handlers in the module (the extraction of exported names is not blind)', () => {
      expect([...exported].sort()).toEqual(['addAttachment', 'deleteAttachment', 'uploadInvoice']);
    });

    it.each(Object.entries(all))('%s uses an i18n text', (_name, action) => {
      expect(action.text).toMatch(/^\{i18n>\w+\}$/);
    });

    it('offers only the delete action when attachments are selected', () => {
      const config =
        manifest['sap.ui5'].routing.targets.InvoicesObjectPage.options.settings
          .controlConfiguration['attachments/@com.sap.vocabularies.UI.v1.LineItem'];
      expect(config.actions.DeleteAttachment.requiresSelection).toBe(true);
      expect(config.actions.AddAttachment.requiresSelection).toBe(false);
    });
  });

  it('is plain JSON without placeholders left from a template', () => {
    expect(manifestText).not.toMatch(/\$\{\w+\}/);
    expect(manifestText).not.toMatch(/TODO|FIXME/);
  });
});

describe('i18n bundles', () => {
  describe('app texts (webapp/i18n)', () => {
    it('have the same keys in English and Spanish', () => {
      expect(Object.keys(webappEs).sort()).toEqual(Object.keys(webappEn).sort());
    });

    it('are not empty (the parser sees the keys; the count is not pinned on purpose)', () => {
      expect(Object.keys(webappEn).length).toBeGreaterThan(0);
    });

    it.each([
      ['English', webappEn],
      ['Spanish', webappEs],
    ])('have no empty values in %s', (_lang, bundle) => {
      for (const [key, value] of Object.entries(bundle)) {
        expect([key, value.length > 0]).toEqual([key, true]);
      }
    });

    it('keep the same placeholders ({0}, {1}) in both languages', () => {
      for (const key of Object.keys(webappEn)) {
        expect([key, placeholders(webappEs[key])]).toEqual([key, placeholders(webappEn[key])]);
      }
    });

    it('translate the texts: no Spanish value is left identical to English where it is a sentence', () => {
      // Short labels such as "Upload" may be identical in both; sentences with a space must differ.
      const untranslated = Object.keys(webappEn).filter(
        key => webappEn[key].includes(' ') && webappEn[key] === webappEs[key],
      );
      expect(untranslated).toEqual([]);
    });

    it('have a #XTIT/#XBUT/#XMSG-style annotation comment (translators) before each key', () => {
      const lines = read(webapp, 'i18n/i18n.properties').split(/\r?\n/);
      lines.forEach((line, i) => {
        if (line.includes('=') && !line.startsWith('#')) {
          expect([line, lines[i - 1]?.startsWith('#')]).toEqual([line, true]);
        }
      });
    });
  });

  describe('annotation texts (_i18n)', () => {
    it('have the same keys in English and Spanish', () => {
      expect(Object.keys(annotationsEs).sort()).toEqual(Object.keys(annotationsEn).sort());
    });

    it('are not empty (the parser sees the keys; the count is not pinned on purpose)', () => {
      expect(Object.keys(annotationsEn).length).toBeGreaterThan(0);
    });

    it.each([
      ['English', annotationsEn],
      ['Spanish', annotationsEs],
    ])('have no empty values in %s', (_lang, bundle) => {
      for (const [key, value] of Object.entries(bundle)) {
        expect([key, value.length > 0]).toEqual([key, true]);
      }
    });
  });

  describe('references resolve in both languages', () => {
    const inBothWebapp = (key: string) => key in webappEn && key in webappEs;
    const inBothAnnotations = (key: string) => key in annotationsEn && key in annotationsEs;

    it('every {{key}} of the manifest exists', () => {
      const keys = collect(manifestText, /\{\{(\w+)\}\}/g);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.filter(k => !inBothWebapp(k))).toEqual([]);
    });

    it('every {i18n>key} of the manifest exists', () => {
      const keys = collect(manifestText, /\{i18n>(\w+)\}/g);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.filter(k => !inBothWebapp(k))).toEqual([]);
    });

    it('every {i18n>key} of the upload fragment exists', () => {
      const keys = collect(fragmentText, /\{i18n>(\w+)\}/g);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.filter(k => !inBothWebapp(k))).toEqual([]);
    });

    it.each(extFiles.map(f => [f.name, f.source]))(
      'every getText("key") of ext/%s exists',
      (_name, source) => {
        const keys = collect(source, /getText\(\s*["'](\w+)["']/g);
        expect(keys.filter(k => !inBothWebapp(k))).toEqual([]);
      },
    );

    it('the getText check sees the texts of InvoiceActions.js (it is not blind)', () => {
      const actions = extFiles.find(f => f.name === 'InvoiceActions.js')?.source ?? '';
      expect(collect(actions, /getText\(\s*["'](\w+)["']/g)).toEqual(
        expect.arrayContaining(['uploadHint', 'invoiceUploaded', 'attachmentDeleted']),
      );
    });

    it('every dialog title key passed to openUploadDialog exists', () => {
      const actions = extFiles.find(f => f.name === 'InvoiceActions.js')?.source ?? '';
      const keys = collect(actions, /openUploadDialog\(\s*api,\s*["'](\w+)["']/g);
      expect(keys.sort()).toEqual(['addAttachmentTitle', 'uploadInvoiceTitle']);
      expect(keys.filter(k => !inBothWebapp(k))).toEqual([]);
    });

    it('every {i18n>key} of the UI annotations exists in app/invoices/_i18n', () => {
      const keys = collect(annotationsSource, /\{i18n>(\w+)\}/g);
      expect(keys.length).toBeGreaterThan(5);
      expect(keys.filter(k => !inBothAnnotations(k))).toEqual([]);
    });

    it('no key of the app bundle is orphaned (all are used by manifest, fragment or scripts)', () => {
      const used = new Set<string>([
        ...collect(manifestText, /\{\{(\w+)\}\}/g),
        ...collect(manifestText, /\{i18n>(\w+)\}/g),
        ...collect(fragmentText, /\{i18n>(\w+)\}/g),
        ...extFiles.flatMap(f => collect(f.source, /getText\(\s*["'](\w+)["']/g)),
        ...extFiles.flatMap(f => collect(f.source, /openUploadDialog\(\s*api,\s*["'](\w+)["']/g)),
      ]);
      expect(Object.keys(webappEn).filter(k => !used.has(k))).toEqual([]);
    });

    it('no key of the annotation bundle is orphaned', () => {
      const used = new Set(collect(annotationsSource, /\{i18n>(\w+)\}/g));
      expect(Object.keys(annotationsEn).filter(k => !used.has(k))).toEqual([]);
    });
  });
});

describe('upload dialog fragment (ext/UploadDialog.fragment.xml)', () => {
  it('has no visible text hard-coded: every text attribute is an {i18n>...} binding', () => {
    const visibleAttributes = ['text', 'title', 'placeholder', 'tooltip', 'buttonText', 'label'];
    const offenders: string[] = [];
    for (const attribute of visibleAttributes) {
      for (const match of fragmentText.matchAll(new RegExp(`\\s${attribute}="([^"]*)"`, 'g'))) {
        if (!/^\{i18n>\w+\}$/.test(match[1])) offenders.push(`${attribute}="${match[1]}"`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('has no text between tags (element content is not translated)', () => {
    const content = fragmentText
      .replace(/<!--[\s\S]*?-->/g, '')
      .split(/<(?:[^>"']|"[^"]*"|'[^']*')*>/) // tags, with quoted attribute values (they contain ">")
      .map(s => s.trim())
      .filter(Boolean);
    expect(content).toEqual([]);
  });

  it('binds the visible texts it has (so the checks above are not vacuous)', () => {
    expect(collect(fragmentText, /\{i18n>(\w+)\}/g).sort()).toEqual([
      'cancel',
      'upload',
      'uploadBrowse',
      'uploadPlaceholder',
      'uploadTooltip',
    ]);
  });

  it('restricts the file picker to PDF, PNG and JPEG (same types as the service)', () => {
    expect(fragmentText).toContain('mimeType="application/pdf,image/png,image/jpeg"');
  });

  it('does not ship inline scripts or event handlers as code', () => {
    expect(fragmentText).not.toMatch(/<script/i);
    expect(fragmentText).not.toMatch(/javascript:/i);
  });
});

describe('UI annotations (compiled model)', () => {
  interface Def {
    elements: Record<string, { target?: string; type?: string; [k: string]: unknown }>;
    actions: Record<string, unknown>;
    [annotation: string]: unknown;
  }
  interface Column {
    $Type?: string;
    Value: { '=': string };
    Criticality?: unknown;
    CriticalityRepresentation?: unknown;
  }
  type Csn = { definitions?: Record<string, Def> };
  let csn: Csn;
  let invoices: Def;

  beforeAll(async () => {
    csn = (await cds.load([
      path.join(repoRoot, 'srv/services/invoice-service.cds'),
      path.join(repoRoot, 'app/index.cds'),
    ])) as Csn;
    invoices = csn.definitions!['InvoiceService.Invoices'];
  });

  it('loads app/index.cds, which pulls in the annotations of the invoices app', () => {
    expect(read(repoRoot, 'app/index.cds')).toContain("using from './invoices/annotations'");
    expect(invoices['@UI.LineItem']).toBeDefined();
  });

  describe('Invoices (InvoiceService)', () => {
    it('has a HeaderInfo with the supplier name as title and the CUIT as description', () => {
      expect(invoices['@UI.HeaderInfo.Title.Value']).toEqual({ '=': 'issuerName' });
      expect(invoices['@UI.HeaderInfo.Description.Value']).toEqual({ '=': 'issuerTaxId' });
      expect(invoices['@UI.HeaderInfo.TypeName']).toMatch(/^\{i18n>\w+\}$/);
      expect(invoices['@UI.HeaderInfo.TypeNamePlural']).toMatch(/^\{i18n>\w+\}$/);
    });

    it('has SelectionFields with status, CUIT, name, voucher type and date', () => {
      const fields = (invoices['@UI.SelectionFields'] as { '=': string }[]).map(f => f['=']);
      expect(fields).toEqual(['status', 'issuerTaxId', 'issuerName', 'invoiceType', 'invoiceDate']);
    });

    it('has a LineItem with CUIT, name, type, number, date, total and status', () => {
      const columns = (invoices['@UI.LineItem'] as { Value: { '=': string } }[]).map(
        c => c.Value['='],
      );
      expect(columns).toEqual(
        expect.arrayContaining([
          'issuerTaxId',
          'issuerName',
          'invoiceType',
          'invoiceNumber',
          'invoiceDate',
          'totalAmount',
          'status',
        ]),
      );
    });

    it('has only plain data columns in the LineItem (no DataFieldFor* records)', () => {
      for (const column of invoices['@UI.LineItem'] as Record<string, unknown>[]) {
        expect(column.$Type).toBeUndefined();
        expect(column.Value).toBeDefined();
      }
    });

    it('colors the status column with statusCriticality', () => {
      const status = (invoices['@UI.LineItem'] as Column[]).find(c => c.Value['='] === 'status');
      expect(status?.Criticality).toEqual({ '=': 'statusCriticality' });
      expect(status?.CriticalityRepresentation).toEqual({ '#': 'WithIcon' });
    });

    it('colors the status in the header data point and in the general data group too', () => {
      expect(invoices['@UI.DataPoint#Status.Criticality']).toEqual({ '=': 'statusCriticality' });
      const general = (invoices['@UI.FieldGroup#General.Data'] as Column[]).find(
        f => f.Value['='] === 'status',
      );
      expect(general?.Criticality).toEqual({ '=': 'statusCriticality' });
    });

    it('binds the criticality to an element that exists in the projection', () => {
      expect(invoices.elements.statusCriticality).toBeDefined();
      expect(invoices.elements.statusCriticality.type).toBe('cds.Integer');
    });

    it('sorts by invoice date, newest first', () => {
      expect(invoices['@UI.PresentationVariant.SortOrder']).toEqual([
        { Property: { '=': 'invoiceDate' }, Descending: true },
      ]);
    });

    it('has the six facets of the Object Page in order, each with an i18n label', () => {
      const facets = invoices['@UI.Facets'] as { ID: string; Label: string; Target: string }[];
      expect(facets.map(f => f.ID)).toEqual([
        'GeneralData',
        'Amounts',
        'Attachments',
        'ExtractionResults',
        'ApprovalTasks',
        'History',
      ]);
      for (const facet of facets) expect(facet.Label).toMatch(/^\{i18n>\w+\}$/);
    });

    it('points every facet at an annotation that exists', () => {
      const facets = invoices['@UI.Facets'] as { Target: string }[];
      for (const { Target } of facets) {
        const [nav, term] = Target.includes('/') ? Target.split('/') : ['', Target];
        const entity = nav ? (invoices.elements[nav].target ?? '') : 'InvoiceService.Invoices';
        const definition = csn.definitions![entity];
        const exists = Object.keys(definition).some(k => k === term || k.startsWith(`${term}.`));
        expect([Target, exists]).toEqual([Target, true]);
      }
    });

    it('shows the extraction results, approval tasks and history tables from their own entities', () => {
      const facets = invoices['@UI.Facets'] as { ID: string; Target: string }[];
      const target = (id: string) => facets.find(f => f.ID === id)?.Target;
      expect(target('Attachments')).toBe('attachments/@UI.PresentationVariant');
      expect(target('ExtractionResults')).toBe('extractionResults/@UI.LineItem');
      expect(target('ApprovalTasks')).toBe('approvalTasks/@UI.LineItem');
      expect(target('History')).toBe('history/@UI.PresentationVariant');
    });

    it('shows the extraction confidence next to the extracted value', () => {
      const results = csn.definitions!['InvoiceService.ExtractionResults'];
      const columns = (results['@UI.LineItem'] as { Value: { '=': string } }[]).map(
        c => c.Value['='],
      );
      expect(columns.indexOf('confidence')).toBe(columns.indexOf('value') + 1);
    });

    it('hides the delete button (UI-only hint, invoices follow their lifecycle)', () => {
      expect(invoices['@UI.DeleteHidden']).toBe(true);
    });
  });

  describe('amounts and currency', () => {
    it.each(['netAmount', 'vatAmount', 'totalAmount'])(
      '%s uses Measures.ISOCurrency with the currency',
      field => {
        expect(invoices.elements[field]['@Measures.ISOCurrency']).toEqual({ '=': 'currency' });
      },
    );

    it('has a currency element to point at', () => {
      expect(invoices.elements.currency).toBeDefined();
    });
  });

  describe('related tables', () => {
    it.each(['InvoiceAttachments', 'ExtractionResults', 'ApprovalTasks', 'InvoiceHistory'])(
      '%s has a LineItem',
      entity => {
        const columns = csn.definitions![`InvoiceService.${entity}`]['@UI.LineItem'] as unknown[];
        expect(Array.isArray(columns)).toBe(true);
        expect(columns.length).toBeGreaterThan(2);
      },
    );

    it('InvoiceAttachments lists the file name, type, size and the downloadable content', () => {
      const columns = (
        csn.definitions!['InvoiceService.InvoiceAttachments']['@UI.LineItem'] as {
          Value: { '=': string };
        }[]
      ).map(c => c.Value['=']);
      expect(columns).toEqual(
        expect.arrayContaining(['fileName', 'mediaType', 'fileSize', 'content']),
      );
    });

    it('the history is read-only in the service (the UI cannot create rows)', () => {
      expect(csn.definitions!['InvoiceService.InvoiceHistory']['@readonly']).toBe(true);
    });
  });

  describe('actions of stage 4 stay out of the UI (they answer 501 until then)', () => {
    const hidden = ['process', 'confirmExtraction', 'retry'];

    it('the actions still exist in the service model (the OData contract is fixed)', () => {
      expect(Object.keys(invoices.actions)).toEqual(expect.arrayContaining(hidden));
    });

    it('no UI annotation of any entity mentions them', () => {
      const offenders: string[] = [];
      for (const [name, definition] of Object.entries(csn.definitions!)) {
        for (const [key, value] of Object.entries(definition)) {
          if (!key.startsWith('@UI.')) continue;
          const text = JSON.stringify(value);
          if (hidden.some(a => text.includes(a))) offenders.push(`${name} ${key}`);
        }
      }
      expect(offenders).toEqual([]);
    });

    it('no UI annotation is a DataFieldForAction or DataFieldForIntentBasedNavigation', () => {
      const offenders: string[] = [];
      for (const [name, definition] of Object.entries(csn.definitions!)) {
        for (const [key, value] of Object.entries(definition)) {
          if (!key.startsWith('@UI.')) continue;
          if (/DataFieldForAction|DataFieldForIntentBasedNavigation/.test(JSON.stringify(value))) {
            offenders.push(`${name} ${key}`);
          }
        }
      }
      expect(offenders).toEqual([]);
    });

    it('Invoices has no UI.Identification (it would carry the action buttons)', () => {
      expect(Object.keys(invoices).filter(k => k.startsWith('@UI.Identification'))).toEqual([]);
    });

    it('the annotation source does not mention the actions outside comments', () => {
      const code = annotationsSource.replace(/\/\/.*$/gm, '');
      for (const action of hidden) expect(code).not.toContain(action);
    });

    it('the manifest does not mention them', () => {
      for (const action of hidden) expect(manifestText).not.toContain(action);
    });

    it('the upload fragment and the scripts do not mention them', () => {
      for (const action of hidden) {
        expect(fragmentText).not.toContain(action);
        for (const file of extFiles)
          expect([file.name, file.source.includes(action)]).toEqual([file.name, false]);
      }
    });
  });

  describe('OData $metadata generated from the model', () => {
    it('carries the LineItem, the Facets and the Criticality as annotations', () => {
      const edmx = cds.compile.to.edmx(csn as never);

      expect(edmx).toContain('Term="UI.LineItem"');
      expect(edmx).toContain('Term="UI.Facets"');
      expect(edmx).toContain('Term="UI.HeaderInfo"');
      expect(edmx).toContain('Term="UI.SelectionFields"');
      expect(edmx).toContain('Term="Measures.ISOCurrency"');
      expect(edmx).toMatch(
        /Property="Criticality"|<PropertyValue Property="Criticality" Path="statusCriticality"/,
      );
    });

    it('does not expose a UI action in the annotations (no DataFieldForAction in the EDMX)', () => {
      const edmx = cds.compile.to.edmx(csn as never);

      expect(edmx).not.toContain('DataFieldForAction');
    });
  });
});

describe('app files', () => {
  it('index.html boots through ComponentSupport with no inline script', () => {
    const html = read(webapp, 'index.html');
    expect(html).toContain('data-sap-ui-on-init="module:sap/ui/core/ComponentSupport"');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>\s*\S/i);
  });

  it('Component.js extends the Fiori elements AppComponent with the JSON manifest', () => {
    const component = read(webapp, 'Component.js');
    expect(component).toContain('sap/fe/core/AppComponent');
    expect(component).toContain('kpmgdemo.invoices.Component');
    expect(component).toContain('manifest: "json"');
  });

  it('the app is picked up by CAP: app/index.cds lists its annotations', () => {
    expect(read(repoRoot, 'app/index.cds')).toMatch(/using from '\.\/invoices\/annotations';/);
  });
});
