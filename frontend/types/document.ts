export type DocumentModule = "program" | "knowledge_center" | "sop";

export type DocumentIndexStatus = "pending" | "indexed" | "failed" | "no_text";

export interface Section {
  section_id: number;
  section_name: string;
  description: string | null;
  module: DocumentModule;
  created_at?: string;
  updated_at?: string;
}

export interface Category {
  category_id: number;
  category_name: string;
  description: string | null;
  document_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface CategoryCreatePayload {
  category_name: string;
  description?: string | null;
}

export interface CategoryUpdatePayload {
  category_name: string;
  description?: string | null;
}

export interface CategoryDeleteResponse {
  message: string;
  category_id: number;
}

export interface Tag {
  tag_id: number;
  tag_name: string;
  document_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface TagCreatePayload {
  tag_name: string;
}

export interface TagUpdatePayload {
  tag_name: string;
}

export interface TagDeleteResponse {
  message: string;
  tag_id: number;
  affected_documents?: number;
}

export interface DocumentUploader {
  user_id: number;
  full_name: string;
  division_name: string;
}

export interface DocumentTag {
  tag_id: number;
  tag_name: string;
}

export interface DocumentSectionRef {
  section_id: number;
  section_name: string;
}

export interface DocumentCategoryRef {
  category_id: number;
  category_name: string;
}

export type DocumentSourceType = "file" | "google_drive";

export interface DocumentItem {
  document_id: number;
  title: string;
  description: string | null;
  source_type: DocumentSourceType;
  external_url: string | null;
  file_name: string | null;
  file_type: string | null;
  file_size: number | null;
  year: number;
  references_link: string | null;
  index_status: DocumentIndexStatus;
  module: DocumentModule;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
  deleted_by?: number | null;
  section: DocumentSectionRef;
  category: DocumentCategoryRef;
  uploader: DocumentUploader;
  tags: DocumentTag[];
  similarity_score?: number;
  content_score?: number;
  metadata_score?: number;
  match_type?: "content" | "metadata" | "both";
}

export interface DocumentPagination {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
}

export interface DocumentListResponse {
  items: DocumentItem[];
  pagination: DocumentPagination;
}

export interface DocumentFilterParams {
  module?: DocumentModule;
  section_id?: number;
  category_id?: number;
  year?: number;
  search?: string;
  page?: number;
  limit?: number;
}

export interface DocumentUploadResponse {
  document_id: number;
  title: string;
  source_type?: DocumentSourceType;
  external_url?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  index_status: DocumentIndexStatus;
  created_at: string;
}

export interface DocumentUpdatePayload {
  title?: string;
  description?: string | null;
  category_id?: number;
  year?: number;
  external_url?: string | null;
  references_link?: string | null;
  tag_ids?: number[];
}

export interface DocumentUpdateResponse {
  document_id: number;
  updated: boolean;
  message: string;
}

export interface DocumentFileReplacementResponse {
  document_id: number;
  file_name: string;
  file_size: number;
  file_type: string;
  index_status: DocumentIndexStatus;
  reindex_result?: any;
  reindex_error?: string | null;
  message: string;
}

export interface DocumentDeleteResponse {
  document_id: number;
  message: string;
}

export interface DocumentDeleter {
  user_id: number;
  full_name: string;
}

export interface TrashDocumentItem extends DocumentItem {
  deleted_at: string;
  deleted_by: number;
  deleter: DocumentDeleter | null;
}

export interface TrashListResponse {
  items: TrashDocumentItem[];
  pagination: DocumentPagination;
}

export interface TrashFilterParams {
  search?: string;
  page?: number;
  limit?: number;
}

export interface DocumentRestoreResponse {
  document_id: number;
  title: string;
  restored: boolean;
  message: string;
}

export interface DescriptionSuggestionResponse {
  status: "success" | "no_text" | "unsupported_format" | "failed";
  summary: string;
  char_count: number;
  message: string;
}

export interface ContactPersonCreator {
  user_id: number;
  full_name: string | null;
}

export interface ContactPerson {
  contact_id: number;
  user_id?: number;
  name: string;
  organization: string | null;
  position: string | null;
  category?: string | null;
  classification?: string | null;
  email: string | null;
  country?: string | null;
  phone: string | null;
  created_at: string;
  updated_at: string;
  creator?: ContactPersonCreator | null;
}

export interface ContactPersonPagination {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
}

export interface ContactPersonListResponse {
  items: ContactPerson[];
  pagination: ContactPersonPagination;
}

export interface ContactReferenceCountry {
  code: string;
  name: string;
}

export interface ContactReferenceData {
  categories: string[];
  countries: ContactReferenceCountry[];
}

export interface ContactPersonCreatePayload {
  name: string;
  category: string;
  organization: string;
  position: string;
  classification: string;
  email: string;
  country: string;
  phone?: string | null;
}

export interface ContactPersonUpdatePayload {
  name?: string;
  category?: string | null;
  organization?: string | null;
  position?: string | null;
  classification?: string | null;
  email?: string | null;
  country?: string | null;
  phone?: string | null;
}

export interface ContactPersonDeleteResponse {
  message: string;
  contact_id: number;
}

export interface DashboardStats {
  whats_up_count: number;
  program_inisiatif_count: number;
  program_doc_count: number;
  knowledge_center_count: number;
  sop_doc_count: number;
  contacts_count: number;
}

export interface RecentDocumentItem extends DocumentItem {
  detail_path: string;
}

export interface DashboardRecentDocumentsResponse {
  items: RecentDocumentItem[];
  pagination: DocumentPagination;
}

export interface DocumentAuditTrailActor {
  name: string | null;
  email: string | null;
  role: string | null;
}

export interface DocumentAuditTrailItem {
  activity_log_id: number;
  action:
    | "DOCUMENT_UPLOADED"
    | "DOCUMENT_DELETED"
    | "DOCUMENT_RESTORED"
    | "DOCUMENT_PHOTOS_ADDED"
    | "DOCUMENT_PHOTO_DELETED";
  document_id: number;
  actor: DocumentAuditTrailActor;
  description: string;
  created_at: string;
  metadata?: Record<string, unknown> | null;
}

export interface DocumentPhoto {
  photo_id: number;
  document_id: number;
  file_name: string;
  file_type: string;
  file_size: number;
  created_at: string;
  url: string;
}

export interface DocumentPhotoDeleteResponse {
  success: boolean;
  photo_id: number;
}
