// Shared helpers for service tests (fictitious data only, mocked local users).
export const users = {
  clerk: { auth: { username: 'clerk', password: '' } },
  approver: { auth: { username: 'approver', password: '' } },
  approver2: { auth: { username: 'approver2', password: '' } },
  senior: { auth: { username: 'senior', password: '' } },
  admin: { auth: { username: 'admin', password: '' } },
};

export const ids = {
  invoiceUploaded: 'b1000000-0000-4000-8000-000000000001',
  invoiceInApprovalArea: 'b1000000-0000-4000-8000-000000000005',
  invoiceInApprovalSenior: 'b1000000-0000-4000-8000-000000000006',
  invoiceRejected: 'b1000000-0000-4000-8000-000000000008',
  taskApprover: 'e1000000-0000-4000-8000-000000000001',
  taskSenior: 'e1000000-0000-4000-8000-000000000002',
  taskApprover2: 'e1000000-0000-4000-8000-000000000003',
  historyFirst: 'c1000000-0000-4000-8000-000000000001',
};

/** Awaits a request expected to fail and returns the HTTP status and error payload. */
export async function failure(
  request: Promise<unknown>,
): Promise<{ status: number; code?: string; message?: string }> {
  try {
    await request;
  } catch (e) {
    const r = (
      e as { response?: { status: number; data?: { error?: { code?: string; message?: string } } } }
    ).response;
    return {
      status: r?.status ?? -1,
      code: r?.data?.error?.code,
      message: r?.data?.error?.message,
    };
  }
  throw new Error('Expected the request to fail but it succeeded');
}

/** Valid body for a new invoice; override fields per test. */
export function newInvoice(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    issuerTaxId: '30799990001',
    issuerName: 'Proveedor Ficticio SA',
    invoiceType: 'A',
    pointOfSale: '00099',
    invoiceNumber: '00009901',
    invoiceDate: '2026-12-01',
    netAmount: 1000,
    vatAmount: 210,
    totalAmount: 1210,
    ...overrides,
  };
}
