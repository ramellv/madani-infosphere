export interface MeetingPhoto {
  photo_id: number;
  url: string;
}

export interface MeetingCreator {
  user_id: number;
  full_name: string;
}

export interface MeetingDocumentUploader {
  user_id: number;
  full_name: string;
}

export interface MeetingDocument {
  document_id: number;
  meeting_id?: number;
  file_name: string;
  file_type: string;
  file_size: number;
  created_at: string;
  updated_at: string;
  uploader: MeetingDocumentUploader;
  download_url: string;
}

export interface MeetingDocumentMutationResponse extends MeetingDocument {
  message?: string;
}

export interface MeetingDocumentDeleteResponse {
  meeting_id: number;
  message: string;
}

export interface WeeklyMeetingItem {
  meeting_id: number;
  meeting_date: string; // YYYY-MM-DD
  agenda: string;
  summary: string | null;
  created_at: string;
  updated_at: string;
  creator: MeetingCreator;
  photos: MeetingPhoto[];
  document?: MeetingDocument | null;
}

export interface WeeklyMeetingPagination {
  page: number;
  limit: number;
  total_items: number;
  total_pages: number;
}

export interface WeeklyMeetingListResponse {
  items: WeeklyMeetingItem[];
  pagination: WeeklyMeetingPagination;
}

export interface WeeklyMeetingMutationResponse {
  meeting_id: number;
  message: string;
}

export interface PhotoDeleteResponse {
  photo_id: number;
  message: string;
}

