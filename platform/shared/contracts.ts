import type { PaymentDirection, Installment, PAYMENT_TYPES } from "./paymentModel";

export type Id = string | number;
export interface Note { id: string; text: string; done: boolean }
export type Notes = Record<string, Note[]>;
export interface Reminder { dueAt: string; repeat: string }
export interface Task extends Note, Reminder { category: string; createdAt: string }
export type ContactCategory = "Family" | "Friends" | "Clients" | "Coworkers" | "Companies" | "Services" | "Other";
export interface Client {
  id: Id;
  name: string;
  category?: ContactCategory;
  phone?: string;
  email?: string;
  notes?: string;
}
export interface ProjectFields {
  name: string;
  url: string;
  clientId: Id;
  price: string;
  currency: string;
  paid: boolean;
  payments: Installment[];
  start: string;
  deadline: string;
}
export interface Project extends ProjectFields {
  id: Id;
  notes?: Note[];
  paymentReminder?: Reminder | null;
  removedFromPayments?: boolean;
  deadlineDays?: string;
}
export interface ProjectForm extends ProjectFields {
  notes: Note[];
  deadlineDays: string;
}
export interface ProjectSummary extends Project {
  priceValue: number;
  remainingValue: number;
  effectivePaid: boolean;
  clientName: string;
  notesList: Note[];
}
export interface Snippet {
  id: string;
  title: string;
  category: string;
  content: string;
  filename?: string;
  language?: string;
  favorite?: boolean;
  updatedAt?: string;
}
export interface LedgerEntry extends Reminder {
  renewalId?: string;
  id?: string;
  kind: Exclude<keyof typeof PAYMENT_TYPES, "project">;
  direction?: PaymentDirection;
  collaboratorDirection?: PaymentDirection;
  cents: number;
  text: string;
  person: string;
  contactId?: Id;
  currency: string;
  notes: string;
  history: { id: string; cents: number; date: string; note: string; kind: string }[];
}
export interface Alert {
  id: string;
  todoId?: string;
  paymentId?: string;
  text: string;
  category: string;
  dueAt: string;
  sentAt: string;
  read: boolean;
  late?: boolean;
  lateByMs?: number;
}
export interface TransferAccount {
  host: string;
  port: string;
  secure: boolean;
  rejectUnauthorized: boolean;
  user: string;
  pass: string;
}
export interface Transfer {
  pairs: { source?: TransferAccount; target?: TransferAccount; backupAccount?: string }[];
  dateFrom?: string;
  dateTo?: string;
  backupId?: string;
}
export interface TransferSummary { folders: number; total: number; copied: number; skipped: number; failed: number }
export interface TransferEvent {
  type?: string;
  at?: string;
  level?: string;
  message: string;
  summary?: TransferSummary;
  folder?: string;
  folders?: string[];
  total?: number;
  count?: number;
  copied?: number;
  failed?: number;
  skipped?: number;
}
export interface MailBackup { id: string; createdAt: string; total: number; accounts?: string[] }
export interface ProductLicense {
  seats: number;
  installations: string[];
  id: string;
  customer: string;
  suffix: string;
  expires: string;
  issued: string;
  revoked: boolean;
}
export interface LocalBackup { id: string; name: string; accounts: string[] }
export interface TransferResult { ok: boolean; total?: number; summary?: TransferSummary }
export type TransferStatus = { running: true } | { result: TransferResult } | { error: string };
export interface MailBridge {
  testConnection(account: TransferAccount): Promise<{ folders: number }>;
  listBackups?(): Promise<MailBackup[]>;
  chooseBackup?(): Promise<LocalBackup | null>;
  startMigration(payload: Transfer): Promise<TransferResult>;
  exportBackup(payload: Transfer): Promise<TransferResult>;
  importBackup(payload: Transfer): Promise<TransferResult>;
  pauseMigration(): void;
  resumeMigration(): void;
  cancelMigration(): void;
  onProgress(callback: (update: TransferEvent) => void): () => void;
}
export interface FileResult { ok: boolean; path?: string; error?: string; data?: string }
export interface Toast { title: string; body: string; id: string }
export interface AppBridge {
  privatePlugins?(): Promise<import("./products").PrivateScan>;
  backup(data: string): Promise<FileResult>;
  restore(): Promise<FileResult>;
  notify?(payload: Toast): Promise<{ ok: boolean; duplicate?: boolean; reason?: string }>;
}
export interface NotesBridge {
  readProjectNotes(): Promise<Notes>;
  writeProjectNotes(notes: Notes): Promise<Notes>;
}
