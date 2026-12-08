export type Ref = { id: string; code: string; name: string };
export type Totals = { opening: string; purchases: string; payments: string; adjustments: string; closing: string; payable: string; advance: string };
export type BankRef = { id: string; reference: string; date: string; bankCode: string; accountNo: string; amount: string; currency: string; description: string; direction: string; counterpartyName: string | null };
export type Movement = { id: string; date: string; kind: string; documentNo: string; description: string; sourceHref?: string; banks: BankRef[]; provisional?: boolean; amount: string; increase: string; decrease: string; balance: string };
export type ReportRow = Totals & { key: string; supplier: Ref; legalEntity: Ref; currency: string; provisional: boolean; issueCount: number; movements: Movement[] };
export type Issue = { supplier: Ref; legalEntity: Ref; currency: string; documentNo: string; message: string; sourceHref: string };
export type Report = { dateFrom: string; dateTo: string; currency: string; generatedAt: string; rows: ReportRow[]; totals: Totals; issues: Issue[]; meta: { page: number; pageSize: number; total: number }; legalEntities: Ref[] };
export type ReportQuery = { dateFrom: string; dateTo: string; currency: string; keyword?: string; supplierPartyId?: string; legalEntityId?: string; page?: number; pageSize?: number };
