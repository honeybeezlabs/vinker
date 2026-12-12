
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "blocked_times": {
                  Row: {
                    "created_at": string,"ends_at": string,"id": string,"instructor_id": string,"reason": string | null,"starts_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_at": string,"id"?: string,"instructor_id": string,"reason"?: string | null,"starts_at": string
                  }
                  Update: {
                    "created_at"?: string,"ends_at"?: string,"id"?: string,"instructor_id"?: string,"reason"?: string | null,"starts_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocked_times_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    }
                  ]
                },"client_errors": {
                  Row: {
                    "app_version": string | null,"created_at": string,"id": string,"message": string,"profile_id": string | null,"stack": string | null,"url": string | null,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "app_version"?: string | null,"created_at"?: string,"id"?: string,"message": string,"profile_id"?: string | null,"stack"?: string | null,"url"?: string | null,"user_agent"?: string | null
                  }
                  Update: {
                    "app_version"?: string | null,"created_at"?: string,"id"?: string,"message"?: string,"profile_id"?: string | null,"stack"?: string | null,"url"?: string | null,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_errors_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"deletion_requests": {
                  Row: {
                    "profile_id": string,"reason": string | null,"requested_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "profile_id": string,"reason"?: string | null,"requested_at"?: string
                  }
                  Update: {
                    "profile_id"?: string,"reason"?: string | null,"requested_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deletion_requests_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"doc_key_backups": {
                  Row: {
                    "blob": string,"created_at": string,"profile_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blob": string,"created_at"?: string,"profile_id": string
                  }
                  Update: {
                    "blob"?: string,"created_at"?: string,"profile_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "doc_key_backups_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"doc_public_keys": {
                  Row: {
                    "created_at": string,"profile_id": string,"public_key": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"profile_id": string,"public_key": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"profile_id"?: string,"public_key"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "doc_public_keys_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "created_at": string,"id": string,"instructor_id": string,"iv": string,"key": string | null,"kind": string,"mime": string,"path": string,"size": number,"student_id": string,"title": string,"uploaded_by": string | null,"wrapped_keys": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"instructor_id": string,"iv": string,"key"?: string | null,"kind": string,"mime": string,"path": string,"size": number,"student_id": string,"title": string,"uploaded_by"?: string | null,"wrapped_keys"?: NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"instructor_id"?: string,"iv"?: string,"key"?: string | null,"kind"?: string,"mime"?: string,"path"?: string,"size"?: number,"student_id"?: string,"title"?: string,"uploaded_by"?: string | null,"wrapped_keys"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"feedback": {
                  Row: {
                    "app_version": string | null,"created_at": string,"id": string,"locale": string | null,"message": string,"mood": number | null,"profile_id": string,"role": string | null,"screen": string | null,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "app_version"?: string | null,"created_at"?: string,"id"?: string,"locale"?: string | null,"message": string,"mood"?: number | null,"profile_id": string,"role"?: string | null,"screen"?: string | null,"user_agent"?: string | null
                  }
                  Update: {
                    "app_version"?: string | null,"created_at"?: string,"id"?: string,"locale"?: string | null,"message"?: string,"mood"?: number | null,"profile_id"?: string,"role"?: string | null,"screen"?: string | null,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "feedback_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"instructor_availability": {
                  Row: {
                    "end_time": string,"id": string,"instructor_id": string,"start_time": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "end_time": string,"id"?: string,"instructor_id": string,"start_time": string,"weekday": number
                  }
                  Update: {
                    "end_time"?: string,"id"?: string,"instructor_id"?: string,"start_time"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "instructor_availability_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    }
                  ]
                },"instructor_business": {
                  Row: {
                    "business_id": string,"created_at": string,"instructor_id": string,"updated_at": string,"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "business_id": string,"created_at"?: string,"instructor_id": string,"updated_at"?: string,"verified_at"?: string | null
                  }
                  Update: {
                    "business_id"?: string,"created_at"?: string,"instructor_id"?: string,"updated_at"?: string,"verified_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "instructor_business_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: true
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    }
                  ]
                },"instructor_pages": {
                  Row: {
                    "about": string | null,"area": string | null,"cover_path": string | null,"created_at": string,"email": string | null,"enabled": boolean,"facebook": string | null,"headline": string | null,"instagram": string | null,"instructor_id": string,"languages": (string)[],"photo_path": string | null,"services": NonNullable<Json>,"show_phone": boolean,"show_price": boolean,"slug": string,"template": string,"tiktok": string | null,"updated_at": string,"website": string | null,"whatsapp": boolean,"years_experience": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "about"?: string | null,"area"?: string | null,"cover_path"?: string | null,"created_at"?: string,"email"?: string | null,"enabled"?: boolean,"facebook"?: string | null,"headline"?: string | null,"instagram"?: string | null,"instructor_id": string,"languages"?: (string)[],"photo_path"?: string | null,"services"?: NonNullable<Json>,"show_phone"?: boolean,"show_price"?: boolean,"slug": string,"template"?: string,"tiktok"?: string | null,"updated_at"?: string,"website"?: string | null,"whatsapp"?: boolean,"years_experience"?: number | null
                  }
                  Update: {
                    "about"?: string | null,"area"?: string | null,"cover_path"?: string | null,"created_at"?: string,"email"?: string | null,"enabled"?: boolean,"facebook"?: string | null,"headline"?: string | null,"instagram"?: string | null,"instructor_id"?: string,"languages"?: (string)[],"photo_path"?: string | null,"services"?: NonNullable<Json>,"show_phone"?: boolean,"show_price"?: boolean,"slug"?: string,"template"?: string,"tiktok"?: string | null,"updated_at"?: string,"website"?: string | null,"whatsapp"?: boolean,"years_experience"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "instructor_pages_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: true
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    }
                  ]
                },"instructor_registry": {
                  Row: {
                    "checked_at": string,"classes": (string)[],"instructor_id": string,"manager": string | null,"permit_code": number | null,"region": string | null,"school_code": number,"school_name": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string,"classes"?: (string)[],"instructor_id": string,"manager"?: string | null,"permit_code"?: number | null,"region"?: string | null,"school_code": number,"school_name": string,"status": string
                  }
                  Update: {
                    "checked_at"?: string,"classes"?: (string)[],"instructor_id"?: string,"manager"?: string | null,"permit_code"?: number | null,"region"?: string | null,"school_code"?: number,"school_name"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "instructor_registry_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: true
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    }
                  ]
                },"instructors": {
                  Row: {
                    "allow_double": boolean,"auto_reminder_hours": number | null,"buffer_minutes": number,"business_name": string | null,"cancel_notice_hours": number,"created_at": string,"id": string,"lesson_minutes": number,"lesson_price": number,"max_days_ahead": number,"max_per_day": number | null,"max_per_week": number | null,"min_notice_hours": number,"target_lessons": number,"test_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_double"?: boolean,"auto_reminder_hours"?: number | null,"buffer_minutes"?: number,"business_name"?: string | null,"cancel_notice_hours"?: number,"created_at"?: string,"id": string,"lesson_minutes"?: number,"lesson_price"?: number,"max_days_ahead"?: number,"max_per_day"?: number | null,"max_per_week"?: number | null,"min_notice_hours"?: number,"target_lessons"?: number,"test_price"?: number
                  }
                  Update: {
                    "allow_double"?: boolean,"auto_reminder_hours"?: number | null,"buffer_minutes"?: number,"business_name"?: string | null,"cancel_notice_hours"?: number,"created_at"?: string,"id"?: string,"lesson_minutes"?: number,"lesson_price"?: number,"max_days_ahead"?: number,"max_per_day"?: number | null,"max_per_week"?: number | null,"min_notice_hours"?: number,"target_lessons"?: number,"test_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "instructors_id_fkey"
      columns: ["id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"expires_at": string,"id": string,"instructor_id": string,"student_id": string | null,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"expires_at"?: string,"id"?: string,"instructor_id": string,"student_id"?: string | null,"token"?: string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"expires_at"?: string,"id"?: string,"instructor_id"?: string,"student_id"?: string | null,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitations_accepted_by_fkey"
      columns: ["accepted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invitations_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"join_requests": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string,"instructor_id": string,"licence_category": string,"message": string | null,"phone": string,"status": string,"student_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name": string,"id"?: string,"instructor_id": string,"licence_category"?: string,"message"?: string | null,"phone": string,"status"?: string,"student_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string,"instructor_id"?: string,"licence_category"?: string,"message"?: string | null,"phone"?: string,"status"?: string,"student_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "join_requests_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "join_requests_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"lessons": {
                  Row: {
                    "cancelled_at": string | null,"cancelled_by": string | null,"created_at": string,"created_by": string | null,"ends_at": string,"id": string,"instructor_id": string,"kind": string,"licence_category": string,"note": string | null,"pickup_location": string | null,"price": number,"reminder_sent_at": string | null,"result": string | null,"starts_at": string,"status": Database["public"]['Enums']["lesson_status"],"student_id": string,"student_rating": number | null,"student_status": string | null,"student_status_at": string | null,"summary": string | null,"units": number,"updated_at": string,"vehicle_id": string | null,"wrapped_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled_at"?: string | null,"cancelled_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"ends_at": string,"id"?: string,"instructor_id": string,"kind"?: string,"licence_category": string,"note"?: string | null,"pickup_location"?: string | null,"price"?: number,"reminder_sent_at"?: string | null,"result"?: string | null,"starts_at": string,"status"?: Database["public"]['Enums']["lesson_status"],"student_id": string,"student_rating"?: number | null,"student_status"?: string | null,"student_status_at"?: string | null,"summary"?: string | null,"units"?: number,"updated_at"?: string,"vehicle_id"?: string | null,"wrapped_at"?: string | null
                  }
                  Update: {
                    "cancelled_at"?: string | null,"cancelled_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"ends_at"?: string,"id"?: string,"instructor_id"?: string,"kind"?: string,"licence_category"?: string,"note"?: string | null,"pickup_location"?: string | null,"price"?: number,"reminder_sent_at"?: string | null,"result"?: string | null,"starts_at"?: string,"status"?: Database["public"]['Enums']["lesson_status"],"student_id"?: string,"student_rating"?: number | null,"student_status"?: string | null,"student_status_at"?: string | null,"summary"?: string | null,"units"?: number,"updated_at"?: string,"vehicle_id"?: string | null,"wrapped_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "lessons_cancelled_by_fkey"
      columns: ["cancelled_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lessons_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lessons_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lessons_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lessons_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"licence_paths": {
                  Row: {
                    "category": string,"held": string,"min_lessons": number | null,"months": number | null,"required": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"held": string,"min_lessons"?: number | null,"months"?: number | null,"required"?: boolean
                  }
                  Update: {
                    "category"?: string,"held"?: string,"min_lessons"?: number | null,"months"?: number | null,"required"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"licence_rules": {
                  Row: {
                    "category": string,"description": string | null,"eyesight": string | null,"lessons_note": string | null,"min_age_lessons": number | null,"min_age_licence": number | null,"min_age_test": number | null,"min_age_theory": number | null,"min_lessons": number | null,"prerequisite": string | null,"seniority": string | null,"source_updated": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"description"?: string | null,"eyesight"?: string | null,"lessons_note"?: string | null,"min_age_lessons"?: number | null,"min_age_licence"?: number | null,"min_age_test"?: number | null,"min_age_theory"?: number | null,"min_lessons"?: number | null,"prerequisite"?: string | null,"seniority"?: string | null,"source_updated"?: string | null
                  }
                  Update: {
                    "category"?: string,"description"?: string | null,"eyesight"?: string | null,"lessons_note"?: string | null,"min_age_lessons"?: number | null,"min_age_licence"?: number | null,"min_age_test"?: number | null,"min_age_theory"?: number | null,"min_lessons"?: number | null,"prerequisite"?: string | null,"seniority"?: string | null,"source_updated"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"messages": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"instructor_id": string,"read_at": string | null,"sender_id": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"instructor_id": string,"read_at"?: string | null,"sender_id"?: string,"student_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"instructor_id"?: string,"read_at"?: string | null,"sender_id"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"notes": {
                  Row: {
                    "body": string,"created_at": string,"id": string,"instructor_id": string,"lesson_id": string | null,"pinned": boolean,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"id"?: string,"instructor_id": string,"lesson_id"?: string | null,"pinned"?: boolean,"student_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"id"?: string,"instructor_id"?: string,"lesson_id"?: string | null,"pinned"?: boolean,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notes_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notes_lesson_id_fkey"
      columns: ["lesson_id"]
isOneToOne: false
      referencedRelation: "lessons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notes_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string | null,"created_at": string,"id": string,"kind": string,"lesson_id": string | null,"params": NonNullable<Json>,"read_at": string | null,"recipient_id": string,"student_id": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"kind": string,"lesson_id"?: string | null,"params"?: NonNullable<Json>,"read_at"?: string | null,"recipient_id": string,"student_id"?: string | null,"title": string
                  }
                  Update: {
                    "body"?: string | null,"created_at"?: string,"id"?: string,"kind"?: string,"lesson_id"?: string | null,"params"?: NonNullable<Json>,"read_at"?: string | null,"recipient_id"?: string,"student_id"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_lesson_id_fkey"
      columns: ["lesson_id"]
isOneToOne: false
      referencedRelation: "lessons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"outbox": {
                  Row: {
                    "attempts": number,"channel": string,"created_at": string,"id": string,"last_error": string | null,"locale": string,"notification_id": string | null,"payload": NonNullable<Json>,"profile_id": string,"sent_at": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"channel": string,"created_at"?: string,"id"?: string,"last_error"?: string | null,"locale"?: string,"notification_id"?: string | null,"payload": NonNullable<Json>,"profile_id": string,"sent_at"?: string | null,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"channel"?: string,"created_at"?: string,"id"?: string,"last_error"?: string | null,"locale"?: string,"notification_id"?: string | null,"payload"?: NonNullable<Json>,"profile_id"?: string,"sent_at"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "outbox_notification_id_fkey"
      columns: ["notification_id"]
isOneToOne: false
      referencedRelation: "notifications"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "outbox_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"full_name": string,"id": string,"locale": string,"notify_push": boolean,"notify_sms": boolean,"phone": string | null,"role": Database["public"]['Enums']["user_role"] | null,"terms_accepted_at": string | null,"terms_version": string | null,"tour_seen_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"full_name"?: string,"id": string,"locale"?: string,"notify_push"?: boolean,"notify_sms"?: boolean,"phone"?: string | null,"role"?: Database["public"]['Enums']["user_role"] | null,"terms_accepted_at"?: string | null,"terms_version"?: string | null,"tour_seen_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"full_name"?: string,"id"?: string,"locale"?: string,"notify_push"?: boolean,"notify_sms"?: boolean,"phone"?: string | null,"role"?: Database["public"]['Enums']["user_role"] | null,"terms_accepted_at"?: string | null,"terms_version"?: string | null,"tour_seen_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"p256dh": string,"profile_id": string,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"p256dh": string,"profile_id": string,"user_agent"?: string | null
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"p256dh"?: string,"profile_id"?: string,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"school_invites": {
                  Row: {
                    "created_at": string,"created_by": string,"expires_at": string,"role": string,"school_id": string,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"expires_at"?: string,"role"?: string,"school_id": string,"token"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"expires_at"?: string,"role"?: string,"school_id"?: string,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "school_invites_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "school_invites_school_id_fkey"
      columns: ["school_id"]
isOneToOne: false
      referencedRelation: "schools"
      referencedColumns: ["id"]
    }
                  ]
                },"school_members": {
                  Row: {
                    "instructor_id": string,"joined_at": string,"permissions": NonNullable<Json>,"role": string,"school_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "instructor_id": string,"joined_at"?: string,"permissions"?: NonNullable<Json>,"role"?: string,"school_id": string
                  }
                  Update: {
                    "instructor_id"?: string,"joined_at"?: string,"permissions"?: NonNullable<Json>,"role"?: string,"school_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "school_members_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: true
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "school_members_school_id_fkey"
      columns: ["school_id"]
isOneToOne: false
      referencedRelation: "schools"
      referencedColumns: ["id"]
    }
                  ]
                },"schools": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"owner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"owner_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"owner_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "schools_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    }
                  ]
                },"sign_requests": {
                  Row: {
                    "body": string,"body_sha256": string,"created_at": string,"id": string,"instructor_id": string,"signature": string | null,"signed_at": string | null,"signer_agent": string | null,"signer_name": string | null,"student_id": string,"template": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"body_sha256": string,"created_at"?: string,"id"?: string,"instructor_id": string,"signature"?: string | null,"signed_at"?: string | null,"signer_agent"?: string | null,"signer_name"?: string | null,"student_id": string,"template": string,"title": string
                  }
                  Update: {
                    "body"?: string,"body_sha256"?: string,"created_at"?: string,"id"?: string,"instructor_id"?: string,"signature"?: string | null,"signed_at"?: string | null,"signer_agent"?: string | null,"signer_name"?: string | null,"student_id"?: string,"template"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sign_requests_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sign_requests_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"skills": {
                  Row: {
                    "area": string,"created_at": string,"id": string,"instructor_id": string,"sort": number,"title": string,"track": string
                  }
                  ComputedFields: never
                  Insert: {
                    "area": string,"created_at"?: string,"id"?: string,"instructor_id": string,"sort"?: number,"title": string,"track"?: string
                  }
                  Update: {
                    "area"?: string,"created_at"?: string,"id"?: string,"instructor_id"?: string,"sort"?: number,"title"?: string,"track"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "skills_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    }
                  ]
                },"student_licences": {
                  Row: {
                    "category": string,"created_at": string,"obtained_on": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"created_at"?: string,"obtained_on": string,"student_id": string
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"obtained_on"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_licences_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"student_licensing": {
                  Row: {
                    "eye_test_at": string | null,"green_form_at": string | null,"student_id": string,"test_fee_paid_at": string | null,"theory_passed_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "eye_test_at"?: string | null,"green_form_at"?: string | null,"student_id": string,"test_fee_paid_at"?: string | null,"theory_passed_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "eye_test_at"?: string | null,"green_form_at"?: string | null,"student_id"?: string,"test_fee_paid_at"?: string | null,"theory_passed_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_licensing_student_id_fkey"
      columns: ["student_id"]
isOneToOne: true
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"student_skills": {
                  Row: {
                    "level": number,"skill_id": string,"student_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "level"?: number,"skill_id": string,"student_id": string,"updated_at"?: string
                  }
                  Update: {
                    "level"?: number,"skill_id"?: string,"student_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_skills_skill_id_fkey"
      columns: ["skill_id"]
isOneToOne: false
      referencedRelation: "skills"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_skills_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"students": {
                  Row: {
                    "address": string | null,"birth_date": string | null,"can_book": boolean,"created_at": string,"default_vehicle_id": string | null,"email": string | null,"full_name": string,"id": string,"id_number": string | null,"instructor_id": string,"is_demo": boolean,"lesson_price": number | null,"licence_category": string,"phone": string | null,"photo_path": string | null,"pickup_location": string | null,"profile_id": string | null,"restrictions": (string)[],"restrictions_note": string | null,"spoken_language": string | null,"status": string,"target_lessons": number | null,"transmission": string,"wants_earlier": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"birth_date"?: string | null,"can_book"?: boolean,"created_at"?: string,"default_vehicle_id"?: string | null,"email"?: string | null,"full_name": string,"id"?: string,"id_number"?: string | null,"instructor_id": string,"is_demo"?: boolean,"lesson_price"?: number | null,"licence_category"?: string,"phone"?: string | null,"photo_path"?: string | null,"pickup_location"?: string | null,"profile_id"?: string | null,"restrictions"?: (string)[],"restrictions_note"?: string | null,"spoken_language"?: string | null,"status"?: string,"target_lessons"?: number | null,"transmission"?: string,"wants_earlier"?: boolean
                  }
                  Update: {
                    "address"?: string | null,"birth_date"?: string | null,"can_book"?: boolean,"created_at"?: string,"default_vehicle_id"?: string | null,"email"?: string | null,"full_name"?: string,"id"?: string,"id_number"?: string | null,"instructor_id"?: string,"is_demo"?: boolean,"lesson_price"?: number | null,"licence_category"?: string,"phone"?: string | null,"photo_path"?: string | null,"pickup_location"?: string | null,"profile_id"?: string | null,"restrictions"?: (string)[],"restrictions_note"?: string | null,"spoken_language"?: string | null,"status"?: string,"target_lessons"?: number | null,"transmission"?: string,"wants_earlier"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "students_default_vehicle_id_fkey"
      columns: ["default_vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "students_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "students_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"theory_attempts": {
                  Row: {
                    "category": string,"correct": number,"created_at": string,"exam": boolean,"id": string,"seconds": number | null,"student_id": string,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"correct": number,"created_at"?: string,"exam"?: boolean,"id"?: string,"seconds"?: number | null,"student_id": string,"total": number
                  }
                  Update: {
                    "category"?: string,"correct"?: number,"created_at"?: string,"exam"?: boolean,"id"?: string,"seconds"?: number | null,"student_id"?: string,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "theory_attempts_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"transactions": {
                  Row: {
                    "amount": number,"created_at": string,"id": string,"instructor_id": string,"kind": string,"method": string | null,"occurred_on": string,"student_id": string,"title": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"id"?: string,"instructor_id": string,"kind": string,"method"?: string | null,"occurred_on"?: string,"student_id": string,"title"?: string | null
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"id"?: string,"instructor_id"?: string,"kind"?: string,"method"?: string | null,"occurred_on"?: string,"student_id"?: string,"title"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"vehicle_logs": {
                  Row: {
                    "cost": number | null,"created_at": string,"id": string,"instructor_id": string,"kind": string,"occurred_on": string,"odometer_km": number | null,"title": string | null,"vehicle_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost"?: number | null,"created_at"?: string,"id"?: string,"instructor_id": string,"kind": string,"occurred_on"?: string,"odometer_km"?: number | null,"title"?: string | null,"vehicle_id": string
                  }
                  Update: {
                    "cost"?: number | null,"created_at"?: string,"id"?: string,"instructor_id"?: string,"kind"?: string,"occurred_on"?: string,"odometer_km"?: number | null,"title"?: string | null,"vehicle_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicle_logs_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicle_logs_vehicle_id_fkey"
      columns: ["vehicle_id"]
isOneToOne: false
      referencedRelation: "vehicles"
      referencedColumns: ["id"]
    }
                  ]
                },"vehicles": {
                  Row: {
                    "active": boolean,"annual_test_until": string | null,"created_at": string,"id": string,"instructor_id": string,"insurance_until": string | null,"is_demo": boolean,"kind": string,"licence_category": string,"licence_until": string | null,"name": string,"notes": string | null,"odometer_km": number | null,"plate": string | null,"school_id": string | null,"transmission": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"annual_test_until"?: string | null,"created_at"?: string,"id"?: string,"instructor_id": string,"insurance_until"?: string | null,"is_demo"?: boolean,"kind"?: string,"licence_category"?: string,"licence_until"?: string | null,"name": string,"notes"?: string | null,"odometer_km"?: number | null,"plate"?: string | null,"school_id"?: string | null,"transmission"?: string
                  }
                  Update: {
                    "active"?: boolean,"annual_test_until"?: string | null,"created_at"?: string,"id"?: string,"instructor_id"?: string,"insurance_until"?: string | null,"is_demo"?: boolean,"kind"?: string,"licence_category"?: string,"licence_until"?: string | null,"name"?: string,"notes"?: string | null,"odometer_km"?: number | null,"plate"?: string | null,"school_id"?: string | null,"transmission"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vehicles_instructor_id_fkey"
      columns: ["instructor_id"]
isOneToOne: false
      referencedRelation: "instructors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vehicles_school_id_fkey"
      columns: ["school_id"]
isOneToOne: false
      referencedRelation: "schools"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_token": string }; Returns: {
              "address": string | null,
"birth_date": string | null,
"can_book": boolean,
"created_at": string,
"default_vehicle_id": string | null,
"email": string | null,
"full_name": string,
"id": string,
"id_number": string | null,
"instructor_id": string,
"is_demo": boolean,
"lesson_price": number | null,
"licence_category": string,
"phone": string | null,
"photo_path": string | null,
"pickup_location": string | null,
"profile_id": string | null,
"restrictions": (string)[],
"restrictions_note": string | null,
"spoken_language": string | null,
"status": string,
"target_lessons": number | null,
"transmission": string,
"wants_earlier": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "students"
        isOneToOne: true
        isSetofReturn: false
      } },
"accept_join_request":
{ Args: { "p_request_id": string }; Returns: {
              "address": string | null,
"birth_date": string | null,
"can_book": boolean,
"created_at": string,
"default_vehicle_id": string | null,
"email": string | null,
"full_name": string,
"id": string,
"id_number": string | null,
"instructor_id": string,
"is_demo": boolean,
"lesson_price": number | null,
"licence_category": string,
"phone": string | null,
"photo_path": string | null,
"pickup_location": string | null,
"profile_id": string | null,
"restrictions": (string)[],
"restrictions_note": string | null,
"spoken_language": string | null,
"status": string,
"target_lessons": number | null,
"transmission": string,
"wants_earlier": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "students"
        isOneToOne: true
        isSetofReturn: false
      } },
"accept_terms":
{ Args: { "p_version": string }; Returns: undefined
                           },
"accounts":
{ Args: Record<PropertyKey, never>; Returns: {
              "balance": number,"charged": number,"full_name": string,"paid": number,"status": string,"student_id": string
            }[]
                           },
"assign_student":
{ Args: { "p_instructor_id": string,"p_student_id": string }; Returns: {
              "address": string | null,
"birth_date": string | null,
"can_book": boolean,
"created_at": string,
"default_vehicle_id": string | null,
"email": string | null,
"full_name": string,
"id": string,
"id_number": string | null,
"instructor_id": string,
"is_demo": boolean,
"lesson_price": number | null,
"licence_category": string,
"phone": string | null,
"photo_path": string | null,
"pickup_location": string | null,
"profile_id": string | null,
"restrictions": (string)[],
"restrictions_note": string | null,
"spoken_language": string | null,
"status": string,
"target_lessons": number | null,
"transmission": string,
"wants_earlier": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "students"
        isOneToOne: true
        isSetofReturn: false
      } },
"available_days":
{ Args: { "p_from": string,"p_instructor"?: string,"p_minutes"?: number,"p_to": string }; Returns: {
              "day": string,"slots": number
            }[]
                           },
"available_slots":
{ Args: { "p_date": string,"p_instructor"?: string,"p_minutes"?: number }; Returns: {
              "ends_at": string,"starts_at": string
            }[]
                           },
"book_lesson":
{ Args: { "p_kind"?: string,"p_minutes"?: number,"p_note"?: string,"p_pickup"?: string,"p_starts_at": string,"p_student_id"?: string,"p_vehicle_id"?: string }; Returns: {
              "cancelled_at": string | null,
"cancelled_by": string | null,
"created_at": string,
"created_by": string | null,
"ends_at": string,
"id": string,
"instructor_id": string,
"kind": string,
"licence_category": string,
"note": string | null,
"pickup_location": string | null,
"price": number,
"reminder_sent_at": string | null,
"result": string | null,
"starts_at": string,
"status": Database["public"]['Enums']["lesson_status"],
"student_id": string,
"student_rating": number | null,
"student_status": string | null,
"student_status_at": string | null,
"summary": string | null,
"units": number,
"updated_at": string,
"vehicle_id": string | null,
"wrapped_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "lessons"
        isOneToOne: true
        isSetofReturn: false
      } },
"book_series":
{ Args: { "p_kind"?: string,"p_note"?: string,"p_starts_at": string,"p_student_id": string,"p_vehicle_id"?: string,"p_weeks": number }; Returns: {
              "booked": boolean,"problem": string,"starts_at": string
            }[]
                           },
"cancel_lesson":
{ Args: { "p_lesson_id": string }; Returns: {
              "cancelled_at": string | null,
"cancelled_by": string | null,
"created_at": string,
"created_by": string | null,
"ends_at": string,
"id": string,
"instructor_id": string,
"kind": string,
"licence_category": string,
"note": string | null,
"pickup_location": string | null,
"price": number,
"reminder_sent_at": string | null,
"result": string | null,
"starts_at": string,
"status": Database["public"]['Enums']["lesson_status"],
"student_id": string,
"student_rating": number | null,
"student_status": string | null,
"student_status_at": string | null,
"summary": string | null,
"units": number,
"updated_at": string,
"vehicle_id": string | null,
"wrapped_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "lessons"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_outbox":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,
"channel": string,
"created_at": string,
"id": string,
"last_error": string | null,
"locale": string,
"notification_id": string | null,
"payload": NonNullable<Json>,
"profile_id": string,
"sent_at": string | null,
"status": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "outbox"
        isOneToOne: false
        isSetofReturn: true
      } },
"clear_demo_data":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"create_school":
{ Args: { "p_name": string }; Returns: {
              "created_at": string,
"id": string,
"name": string,
"owner_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "schools"
        isOneToOne: true
        isSetofReturn: false
      } },
"document_recipients":
{ Args: { "p_student_id": string }; Returns: {
              "instructor_id": string,"instructor_key": Json,"student_key": Json,"student_profile_id": string
            }[]
                           },
"edit_lesson":
{ Args: { "p_lesson_id": string,"p_patch": Json }; Returns: {
              "cancelled_at": string | null,
"cancelled_by": string | null,
"created_at": string,
"created_by": string | null,
"ends_at": string,
"id": string,
"instructor_id": string,
"kind": string,
"licence_category": string,
"note": string | null,
"pickup_location": string | null,
"price": number,
"reminder_sent_at": string | null,
"result": string | null,
"starts_at": string,
"status": Database["public"]['Enums']["lesson_status"],
"student_id": string,
"student_rating": number | null,
"student_status": string | null,
"student_status_at": string | null,
"summary": string | null,
"units": number,
"updated_at": string,
"vehicle_id": string | null,
"wrapped_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "lessons"
        isOneToOne: true
        isSetofReturn: false
      } },
"import_students":
{ Args: { "p_rows": Json }; Returns: {
              "reason": string,"row_index": number,"status": string,"student_id": string
            }[]
                           },
"invitation_preview":
{ Args: { "p_token": string }; Returns: {
              "instructor_name": string,"student_name": string,"valid": boolean
            }[]
                           },
"join_school":
{ Args: { "p_token": string }; Returns: {
              "created_at": string,
"id": string,
"name": string,
"owner_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "schools"
        isOneToOne: true
        isSetofReturn: false
      } },
"leave_school":
{ Args: { "p_instructor_id"?: string }; Returns: undefined
                           },
"lesson_eta":
{ Args: { "p_lesson_id": string,"p_status": string }; Returns: {
              "cancelled_at": string | null,
"cancelled_by": string | null,
"created_at": string,
"created_by": string | null,
"ends_at": string,
"id": string,
"instructor_id": string,
"kind": string,
"licence_category": string,
"note": string | null,
"pickup_location": string | null,
"price": number,
"reminder_sent_at": string | null,
"result": string | null,
"starts_at": string,
"status": Database["public"]['Enums']["lesson_status"],
"student_id": string,
"student_rating": number | null,
"student_status": string | null,
"student_status_at": string | null,
"summary": string | null,
"units": number,
"updated_at": string,
"vehicle_id": string | null,
"wrapped_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "lessons"
        isOneToOne: true
        isSetofReturn: false
      } },
"load_demo_data":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"mark_messages_read":
{ Args: { "p_student_id": string }; Returns: number
                           },
"mark_reminder_sent":
{ Args: { "p_lesson_id": string }; Returns: undefined
                           },
"monthly_report":
{ Args: { "p_month": string }; Returns: Json
                           },
"my_permissions":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"my_team":
{ Args: Record<PropertyKey, never>; Returns: {
              "full_name": string,"instructor_id": string,"is_me": boolean,"role": string
            }[]
                           },
"price_unpriced_lessons":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"public_instructor_page":
{ Args: { "p_slug": string }; Returns: Json
                           },
"publish_document_keys":
{ Args: { "p_backup": string,"p_public_key": Json }; Returns: undefined
                           },
"rate_lesson":
{ Args: { "p_lesson_id": string,"p_rating": number }; Returns: {
              "cancelled_at": string | null,
"cancelled_by": string | null,
"created_at": string,
"created_by": string | null,
"ends_at": string,
"id": string,
"instructor_id": string,
"kind": string,
"licence_category": string,
"note": string | null,
"pickup_location": string | null,
"price": number,
"reminder_sent_at": string | null,
"result": string | null,
"starts_at": string,
"status": Database["public"]['Enums']["lesson_status"],
"student_id": string,
"student_rating": number | null,
"student_status": string | null,
"student_status_at": string | null,
"summary": string | null,
"units": number,
"updated_at": string,
"vehicle_id": string | null,
"wrapped_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "lessons"
        isOneToOne: true
        isSetofReturn: false
      } },
"readiness_report":
{ Args: Record<PropertyKey, never>; Returns: {
              "eye_ok": boolean,"fee_ok": boolean,"form_ok": boolean,"full_name": string,"grade_ok": boolean,"internal_ok": boolean,"lessons_done": number,"lessons_ok": boolean,"licence_category": string,"next_test_at": string,"ready": boolean,"status": string,"student_id": string,"target": number,"theory_ok": boolean
            }[]
                           },
"release_employee":
{ Args: { "p_instructor_id": string }; Returns: undefined
                           },
"request_to_join":
{ Args: { "p_category"?: string,"p_full_name": string,"p_message"?: string,"p_phone": string,"p_slug": string }; Returns: undefined
                           },
"reschedule_lesson":
{ Args: { "p_lesson_id": string,"p_starts_at": string }; Returns: {
              "cancelled_at": string | null,
"cancelled_by": string | null,
"created_at": string,
"created_by": string | null,
"ends_at": string,
"id": string,
"instructor_id": string,
"kind": string,
"licence_category": string,
"note": string | null,
"pickup_location": string | null,
"price": number,
"reminder_sent_at": string | null,
"result": string | null,
"starts_at": string,
"status": Database["public"]['Enums']["lesson_status"],
"student_id": string,
"student_rating": number | null,
"student_status": string | null,
"student_status_at": string | null,
"summary": string | null,
"units": number,
"updated_at": string,
"vehicle_id": string | null,
"wrapped_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "lessons"
        isOneToOne: true
        isSetofReturn: false
      } },
"school_invite":
{ Args: { "p_role"?: string }; Returns: string
                           },
"school_invite_preview":
{ Args: { "p_token": string }; Returns: {
              "owner_name": string,"role": string,"school_name": string
            }[]
                           },
"school_overview":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"set_availability":
{ Args: { "p_days": Json }; Returns: {
              "end_time": string,
"id": string,
"instructor_id": string,
"start_time": string,
"weekday": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "instructor_availability"
        isOneToOne: false
        isSetofReturn: true
      } },
"set_employee_permissions":
{ Args: { "p_instructor_id": string,"p_permissions": Json }; Returns: Json
                           },
"set_wants_earlier":
{ Args: { "p_on": boolean }; Returns: boolean
                           },
"setup_instructor":
{ Args: { "p_days": Json,"p_full_name": string,"p_lesson_minutes": number,"p_lesson_price"?: number,"p_phone": string,"p_vehicle_name"?: string,"p_vehicle_plate"?: string }; Returns: {
              "allow_double": boolean,
"auto_reminder_hours": number | null,
"buffer_minutes": number,
"business_name": string | null,
"cancel_notice_hours": number,
"created_at": string,
"id": string,
"lesson_minutes": number,
"lesson_price": number,
"max_days_ahead": number,
"max_per_day": number | null,
"max_per_week": number | null,
"min_notice_hours": number,
"target_lessons": number,
"test_price": number
            }
                          SetofOptions: {
        from: "*"
        to: "instructors"
        isOneToOne: true
        isSetofReturn: false
      } },
"share_vehicle":
{ Args: { "p_shared": boolean,"p_vehicle_id": string }; Returns: {
              "active": boolean,
"annual_test_until": string | null,
"created_at": string,
"id": string,
"instructor_id": string,
"insurance_until": string | null,
"is_demo": boolean,
"kind": string,
"licence_category": string,
"licence_until": string | null,
"name": string,
"notes": string | null,
"odometer_km": number | null,
"plate": string | null,
"school_id": string | null,
"transmission": string
            }
                          SetofOptions: {
        from: "*"
        to: "vehicles"
        isOneToOne: true
        isSetofReturn: false
      } },
"sign_document":
{ Args: { "p_agent"?: string,"p_body_sha256": string,"p_request_id": string,"p_signature": string,"p_signer_name": string }; Returns: {
              "body": string,
"body_sha256": string,
"created_at": string,
"id": string,
"instructor_id": string,
"signature": string | null,
"signed_at": string | null,
"signer_agent": string | null,
"signer_name": string | null,
"student_id": string,
"template": string,
"title": string
            }
                          SetofOptions: {
        from: "*"
        to: "sign_requests"
        isOneToOne: true
        isSetofReturn: false
      } },
"slug_available":
{ Args: { "p_slug": string }; Returns: boolean
                           },
"student_overview":
{ Args: { "p_student_id"?: string }; Returns: Json
                           },
"team_day":
{ Args: { "p_day": string }; Returns: {
              "ends_at": string,"instructor_id": string,"instructor_name": string,"kind": string,"lesson_id": string,"starts_at": string,"status": string,"student_id": string,"student_name": string,"vehicle_name": string
            }[]
                           },
"team_permissions":
{ Args: Record<PropertyKey, never>; Returns: {
              "instructor_id": string,"permissions": Json
            }[]
                           },
"unpriced_lessons_count":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"update_my_details":
{ Args: { "p_full_name": string,"p_phone": string,"p_pickup"?: string }; Returns: {
              "created_at": string,
"full_name": string,
"id": string,
"locale": string,
"notify_push": boolean,
"notify_sms": boolean,
"phone": string | null,
"role": Database["public"]['Enums']["user_role"] | null,
"terms_accepted_at": string | null,
"terms_version": string | null,
"tour_seen_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "profiles"
        isOneToOne: true
        isSetofReturn: false
      } },
"update_my_profile":
{ Args: { "p_photo_path": string,"p_spoken_language": string }; Returns: {
              "address": string | null,
"birth_date": string | null,
"can_book": boolean,
"created_at": string,
"default_vehicle_id": string | null,
"email": string | null,
"full_name": string,
"id": string,
"id_number": string | null,
"instructor_id": string,
"is_demo": boolean,
"lesson_price": number | null,
"licence_category": string,
"phone": string | null,
"photo_path": string | null,
"pickup_location": string | null,
"profile_id": string | null,
"restrictions": (string)[],
"restrictions_note": string | null,
"spoken_language": string | null,
"status": string,
"target_lessons": number | null,
"transmission": string,
"wants_earlier": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "students"
        isOneToOne: true
        isSetofReturn: false
      } },
"upgrade_licence":
{ Args: { "p_category": string,"p_student_id": string }; Returns: {
              "address": string | null,
"birth_date": string | null,
"can_book": boolean,
"created_at": string,
"default_vehicle_id": string | null,
"email": string | null,
"full_name": string,
"id": string,
"id_number": string | null,
"instructor_id": string,
"is_demo": boolean,
"lesson_price": number | null,
"licence_category": string,
"phone": string | null,
"photo_path": string | null,
"pickup_location": string | null,
"profile_id": string | null,
"restrictions": (string)[],
"restrictions_note": string | null,
"spoken_language": string | null,
"status": string,
"target_lessons": number | null,
"transmission": string,
"wants_earlier": boolean
            }
                          SetofOptions: {
        from: "*"
        to: "students"
        isOneToOne: true
        isSetofReturn: false
      } },
"vehicle_board":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "ends_at": string,"instructor_id": string,"instructor_name": string,"mine": boolean,"starts_at": string,"vehicle_id": string,"vehicle_name": string
            }[]
                           },
"wrap_up_lesson":
{ Args: { "p_attended": boolean,"p_lesson_id": string,"p_method"?: string,"p_payment"?: number,"p_skills"?: Json,"p_summary"?: string }; Returns: {
              "cancelled_at": string | null,
"cancelled_by": string | null,
"created_at": string,
"created_by": string | null,
"ends_at": string,
"id": string,
"instructor_id": string,
"kind": string,
"licence_category": string,
"note": string | null,
"pickup_location": string | null,
"price": number,
"reminder_sent_at": string | null,
"result": string | null,
"starts_at": string,
"status": Database["public"]['Enums']["lesson_status"],
"student_id": string,
"student_rating": number | null,
"student_status": string | null,
"student_status_at": string | null,
"summary": string | null,
"units": number,
"updated_at": string,
"vehicle_id": string | null,
"wrapped_at": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "lessons"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "lesson_status": "scheduled"|"cancelled"|"no_show","user_role": "instructor"|"student"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "lesson_status": ["scheduled", "cancelled", "no_show"],"user_role": ["instructor", "student"]
          }
        }
} as const
