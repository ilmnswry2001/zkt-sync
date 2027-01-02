export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      attendance_daily_overtime: {
        Row: {
          employee_id: string
          overtime_hours: number
          updated_at: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          overtime_hours?: number
          updated_at?: string
          work_date: string
        }
        Update: {
          employee_id?: string
          overtime_hours?: number
          updated_at?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_daily_overtime_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_daily_overtime_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_day_status: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          notes: string | null
          overtime_hours: number
          status: Database["public"]["Enums"]["day_status"]
          updated_at: string
          updated_by: string | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          notes?: string | null
          overtime_hours?: number
          status: Database["public"]["Enums"]["day_status"]
          updated_at?: string
          updated_by?: string | null
          work_date: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          notes?: string | null
          overtime_hours?: number
          status?: Database["public"]["Enums"]["day_status"]
          updated_at?: string
          updated_by?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_day_status_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_day_status_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_log_archives: {
        Row: {
          archived_at: string
          attendance_log_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string
          attendance_log_id: string
        }
        Update: {
          archived_at?: string
          attendance_log_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_log_archives_attendance_log_id_fkey"
            columns: ["attendance_log_id"]
            isOneToOne: true
            referencedRelation: "attendance_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_log_archives_attendance_log_id_fkey"
            columns: ["attendance_log_id"]
            isOneToOne: true
            referencedRelation: "reviewed_punches"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_logs: {
        Row: {
          client_event_id: string | null
          client_recorded_at: string | null
          created_at: string
          device_id: string | null
          device_info: Json | null
          distance_meters: number | null
          employee_id: string | null
          employee_no: string
          external_log_id: number | null
          face_match_score: number | null
          gps_accuracy_meters: number | null
          id: string
          is_liveness_verified: boolean
          is_suspicious: boolean
          latitude: number | null
          longitude: number | null
          self_event_type: string | null
          selfie_path: string | null
          site_id: string | null
          source: string
          status: number | null
          submitted_offline: boolean
          upload_id: string | null
          verify_time: string
          verify_type: number | null
        }
        ComputedFields: never
        Insert: {
          client_event_id?: string | null
          client_recorded_at?: string | null
          created_at?: string
          device_id?: string | null
          device_info?: Json | null
          distance_meters?: number | null
          employee_id?: string | null
          employee_no: string
          external_log_id?: number | null
          face_match_score?: number | null
          gps_accuracy_meters?: number | null
          id?: string
          is_liveness_verified?: boolean
          is_suspicious?: boolean
          latitude?: number | null
          longitude?: number | null
          self_event_type?: string | null
          selfie_path?: string | null
          site_id?: string | null
          source?: string
          status?: number | null
          submitted_offline?: boolean
          upload_id?: string | null
          verify_time: string
          verify_type?: number | null
        }
        Update: {
          client_event_id?: string | null
          client_recorded_at?: string | null
          created_at?: string
          device_id?: string | null
          device_info?: Json | null
          distance_meters?: number | null
          employee_id?: string | null
          employee_no?: string
          external_log_id?: number | null
          face_match_score?: number | null
          gps_accuracy_meters?: number | null
          id?: string
          is_liveness_verified?: boolean
          is_suspicious?: boolean
          latitude?: number | null
          longitude?: number | null
          self_event_type?: string | null
          selfie_path?: string | null
          site_id?: string | null
          source?: string
          status?: number | null
          submitted_offline?: boolean
          upload_id?: string | null
          verify_time?: string
          verify_type?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_logs_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_logs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_logs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_logs_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_logs_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "uploaded_files"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_push_reminders: {
        Row: {
          employee_id: string
          id: string
          reminder_date: string
          reminder_type: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          id?: string
          reminder_date: string
          reminder_type: string
          sent_at?: string
        }
        Update: {
          employee_id?: string
          id?: string
          reminder_date?: string
          reminder_type?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_push_reminders_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_push_reminders_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_push_subscriptions: {
        Row: {
          employee_id: string
          endpoint: string
          id: string
          subscription: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          endpoint: string
          id?: string
          subscription: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          employee_id?: string
          endpoint?: string
          id?: string
          subscription?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_push_subscriptions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_push_subscriptions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_suspicious_attempts: {
        Row: {
          attempted_at: string
          client_recorded_at: string | null
          created_at: string
          employee_id: string
          id: string
          latitude: number
          longitude: number
          reason: string
          selfie_path: string | null
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          client_recorded_at?: string | null
          created_at?: string
          employee_id: string
          id?: string
          latitude: number
          longitude: number
          reason: string
          selfie_path?: string | null
        }
        Update: {
          attempted_at?: string
          client_recorded_at?: string | null
          created_at?: string
          employee_id?: string
          id?: string
          latitude?: number
          longitude?: number
          reason?: string
          selfie_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_suspicious_attempts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_suspicious_attempts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_inventory_decisions: {
        Row: {
          actor_id: string
          amount_iqd: number | null
          decided_at: string
          id: number
          operating_day: string
          outcome: string
          reason: string | null
          report_id: string
          report_version: string
          review_token: string
          site_id: string
          snapshot: NonNullable<Json>
          source_version: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          amount_iqd?: number | null
          decided_at?: string
          id?: never
          operating_day: string
          outcome: string
          reason?: string | null
          report_id: string
          report_version: string
          review_token: string
          site_id: string
          snapshot: NonNullable<Json>
          source_version: string
        }
        Update: {
          actor_id?: string
          amount_iqd?: number | null
          decided_at?: string
          id?: never
          operating_day?: string
          outcome?: string
          reason?: string | null
          report_id?: string
          report_version?: string
          review_token?: string
          site_id?: string
          snapshot?: NonNullable<Json>
          source_version?: string
        }
        Relationships: []
      }
      daily_workshop_members: {
        Row: {
          created_at: string
          employee_id: string
          id: string
          is_active: boolean
          role_label: string | null
          updated_at: string
          workshop_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          id?: string
          is_active?: boolean
          role_label?: string | null
          updated_at?: string
          workshop_id: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          id?: string
          is_active?: boolean
          role_label?: string | null
          updated_at?: string
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_workshop_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_workshop_members_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_workshop_members_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "daily_workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_workshop_report_lines: {
        Row: {
          attended: boolean
          created_at: string
          employee_id: string | null
          employee_name_snapshot: string
          employee_no_snapshot: string
          id: string
          report_id: string
          role_label: string | null
          site_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attended?: boolean
          created_at?: string
          employee_id?: string | null
          employee_name_snapshot: string
          employee_no_snapshot: string
          id?: string
          report_id: string
          role_label?: string | null
          site_id?: string | null
          updated_at?: string
        }
        Update: {
          attended?: boolean
          created_at?: string
          employee_id?: string | null
          employee_name_snapshot?: string
          employee_no_snapshot?: string
          id?: string
          report_id?: string
          role_label?: string | null
          site_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_workshop_report_lines_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_workshop_report_lines_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_workshop_report_lines_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "daily_workshop_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_workshop_report_lines_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_workshop_reports: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          recorded_by: string | null
          report_date: string
          updated_at: string
          work_activity: string
          work_site_id: string | null
          workshop_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          recorded_by?: string | null
          report_date: string
          updated_at?: string
          work_activity?: string
          work_site_id?: string | null
          workshop_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          recorded_by?: string | null
          report_date?: string
          updated_at?: string
          work_activity?: string
          work_site_id?: string | null
          workshop_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_workshop_reports_work_site_id_fkey"
            columns: ["work_site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_workshop_reports_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "daily_workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_workshops: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          home_site_id: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          specialty: string
          supervisor_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string
          home_site_id?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          specialty?: string
          supervisor_name?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          home_site_id?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          specialty?: string
          supervisor_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_workshops_home_site_id_fkey"
            columns: ["home_site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      department_managers: {
        Row: {
          created_at: string
          department_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_managers_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      department_ticket_messages: {
        Row: {
          author_id: string
          created_at: string
          id: string
          message: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string
          created_at?: string
          id?: string
          message: string
          ticket_id: string
        }
        Update: {
          author_id?: string
          created_at?: string
          id?: string
          message?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "department_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      department_tickets: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string
          details: string
          due_at: string | null
          id: string
          priority: string
          source_department_id: string | null
          status: string
          subject: string
          target_department_id: string
          ticket_no: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string
          details: string
          due_at?: string | null
          id?: string
          priority?: string
          source_department_id?: string | null
          status?: string
          subject: string
          target_department_id: string
          ticket_no?: number
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string
          details?: string
          due_at?: string | null
          id?: string
          priority?: string
          source_department_id?: string | null
          status?: string
          subject?: string
          target_department_id?: string
          ticket_no?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_tickets_source_department_id_fkey"
            columns: ["source_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_tickets_target_department_id_fkey"
            columns: ["target_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          created_at: string
          description: string | null
          external_id: number | null
          id: string
          is_planning_department: boolean
          manager_user_id: string | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          external_id?: number | null
          id?: string
          is_planning_department?: boolean
          manager_user_id?: string | null
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          external_id?: number | null
          id?: string
          is_planning_department?: boolean
          manager_user_id?: string | null
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      device_movement_archives: {
        Row: {
          archived_at: string
          device_sync_record_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string
          device_sync_record_id: string
        }
        Update: {
          archived_at?: string
          device_sync_record_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_movement_archives_device_sync_record_id_fkey"
            columns: ["device_sync_record_id"]
            isOneToOne: true
            referencedRelation: "device_sync_records"
            referencedColumns: ["id"]
          },
        ]
      }
      device_sync_commands: {
        Row: {
          completed_at: string | null
          device_id: string
          error_message: string | null
          id: string
          requested_at: string
          requested_by: string
          result: NonNullable<Json>
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          device_id: string
          error_message?: string | null
          id?: string
          requested_at?: string
          requested_by: string
          result?: NonNullable<Json>
          started_at?: string | null
          status?: string
        }
        Update: {
          completed_at?: string | null
          device_id?: string
          error_message?: string | null
          id?: string
          requested_at?: string
          requested_by?: string
          result?: NonNullable<Json>
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_sync_commands_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      device_sync_keys: {
        Row: {
          created_at: string
          created_by: string | null
          device_id: string
          id: string
          key_hash: string
          key_prefix: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          device_id: string
          id?: string
          key_hash: string
          key_prefix: string
          revoked_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          device_id?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "device_sync_keys_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      device_sync_records: {
        Row: {
          archived_at: string | null
          archived_by: string | null
          attendance_log_id: string | null
          created_at: string
          device_id: string | null
          employee_id: string | null
          employee_no: string | null
          error_message: string | null
          external_log_id: number | null
          id: string
          processing_status: string
          status: number | null
          sync_batch_id: string
          upload_id: string | null
          upload_row_index: number | null
          user_pin: string
          verify_time: string
          verify_type: number | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          archived_by?: string | null
          attendance_log_id?: string | null
          created_at?: string
          device_id?: string | null
          employee_id?: string | null
          employee_no?: string | null
          error_message?: string | null
          external_log_id?: number | null
          id?: string
          processing_status?: string
          status?: number | null
          sync_batch_id: string
          upload_id?: string | null
          upload_row_index?: number | null
          user_pin: string
          verify_time: string
          verify_type?: number | null
        }
        Update: {
          archived_at?: string | null
          archived_by?: string | null
          attendance_log_id?: string | null
          created_at?: string
          device_id?: string | null
          employee_id?: string | null
          employee_no?: string | null
          error_message?: string | null
          external_log_id?: number | null
          id?: string
          processing_status?: string
          status?: number | null
          sync_batch_id?: string
          upload_id?: string | null
          upload_row_index?: number | null
          user_pin?: string
          verify_time?: string
          verify_type?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "device_sync_records_attendance_log_id_fkey"
            columns: ["attendance_log_id"]
            isOneToOne: false
            referencedRelation: "attendance_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sync_records_attendance_log_id_fkey"
            columns: ["attendance_log_id"]
            isOneToOne: false
            referencedRelation: "reviewed_punches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sync_records_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sync_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sync_records_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sync_records_sync_batch_id_fkey"
            columns: ["sync_batch_id"]
            isOneToOne: false
            referencedRelation: "sync_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_sync_records_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "uploaded_files"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          auto_last_sync_at: string | null
          auto_synced_logs_total: number
          created_at: string
          description: string | null
          id: string
          ip_address: string | null
          last_sync_at: string | null
          location: string | null
          name: string
          serial_number: string | null
          status: Database["public"]["Enums"]["device_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_last_sync_at?: string | null
          auto_synced_logs_total?: number
          created_at?: string
          description?: string | null
          id?: string
          ip_address?: string | null
          last_sync_at?: string | null
          location?: string | null
          name: string
          serial_number?: string | null
          status?: Database["public"]["Enums"]["device_status"]
          updated_at?: string
        }
        Update: {
          auto_last_sync_at?: string | null
          auto_synced_logs_total?: number
          created_at?: string
          description?: string | null
          id?: string
          ip_address?: string | null
          last_sync_at?: string | null
          location?: string | null
          name?: string
          serial_number?: string | null
          status?: Database["public"]["Enums"]["device_status"]
          updated_at?: string
        }
        Relationships: []
      }
      digital_form_submissions: {
        Row: {
          employee_id: string
          form_data: NonNullable<Json>
          id: string
          review_notes: string | null
          reviewed_at: string | null
          reviewer_id: string | null
          status: string
          submitted_at: string
          template_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          form_data?: NonNullable<Json>
          id?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          submitted_at?: string
          template_id: string
        }
        Update: {
          employee_id?: string
          form_data?: NonNullable<Json>
          id?: string
          review_notes?: string | null
          reviewed_at?: string | null
          reviewer_id?: string | null
          status?: string
          submitted_at?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "digital_form_submissions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_form_submissions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "digital_form_submissions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "digital_form_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      digital_form_templates: {
        Row: {
          category: string | null
          created_at: string
          description: string | null
          fields_schema: NonNullable<Json>
          id: string
          is_active: boolean
          target_audience: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          description?: string | null
          fields_schema?: NonNullable<Json>
          id?: string
          is_active?: boolean
          target_audience?: string | null
          title: string
        }
        Update: {
          category?: string | null
          created_at?: string
          description?: string | null
          fields_schema?: NonNullable<Json>
          id?: string
          is_active?: boolean
          target_audience?: string | null
          title?: string
        }
        Relationships: []
      }
      employee_advance_closures: {
        Row: {
          action: string
          advance_id: string
          amount: number
          closed_at: string
          closed_by: string | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          action: string
          advance_id: string
          amount: number
          closed_at?: string
          closed_by?: string | null
          reason: string
        }
        Update: {
          action?: string
          advance_id?: string
          amount?: number
          closed_at?: string
          closed_by?: string | null
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_advance_closures_advance_id_fkey"
            columns: ["advance_id"]
            isOneToOne: true
            referencedRelation: "employee_advances"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_advance_installments: {
        Row: {
          advance_id: string
          amount: number
          created_at: string
          deducted_amount: number
          id: string
          month: string
          payroll_run_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          advance_id: string
          amount: number
          created_at?: string
          deducted_amount?: number
          id?: string
          month: string
          payroll_run_id?: string | null
          status?: string
        }
        Update: {
          advance_id?: string
          amount?: number
          created_at?: string
          deducted_amount?: number
          id?: string
          month?: string
          payroll_run_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_advance_installments_advance_id_fkey"
            columns: ["advance_id"]
            isOneToOne: false
            referencedRelation: "employee_advances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_advance_installments_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_advances: {
        Row: {
          amount: number
          approved_by: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          first_deduction_month: string
          id: string
          installment_amount: number
          installments_count: number
          purpose: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          employee_id: string
          first_deduction_month: string
          id?: string
          installment_amount: number
          installments_count: number
          purpose?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string
          first_deduction_month?: string
          id?: string
          installment_amount?: number
          installments_count?: number
          purpose?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_advances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_advances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_certificate_changes: {
        Row: {
          actor_id: string | null
          certificate_id: string
          changed_at: string
          current_value: NonNullable<Json>
          id: number
          previous: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          certificate_id: string
          changed_at?: string
          current_value: NonNullable<Json>
          id?: never
          previous: NonNullable<Json>
        }
        Update: {
          actor_id?: string | null
          certificate_id?: string
          changed_at?: string
          current_value?: NonNullable<Json>
          id?: never
          previous?: NonNullable<Json>
        }
        Relationships: []
      }
      employee_certifications: {
        Row: {
          attachment_url: string | null
          certificate_no: string | null
          course_type_id: string
          created_by: string | null
          employee_id: string
          expiry_date: string | null
          id: string
          issue_date: string | null
          issuer_name: string | null
          renewal_date: string | null
          renewed_from_id: string | null
          request_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attachment_url?: string | null
          certificate_no?: string | null
          course_type_id: string
          created_by?: string | null
          employee_id: string
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          issuer_name?: string | null
          renewal_date?: string | null
          renewed_from_id?: string | null
          request_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attachment_url?: string | null
          certificate_no?: string | null
          course_type_id?: string
          created_by?: string | null
          employee_id?: string
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          issuer_name?: string | null
          renewal_date?: string | null
          renewed_from_id?: string | null
          request_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_certifications_course_type_id_fkey"
            columns: ["course_type_id"]
            isOneToOne: false
            referencedRelation: "training_course_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_certifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_certifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_certifications_renewed_from_id_fkey"
            columns: ["renewed_from_id"]
            isOneToOne: false
            referencedRelation: "certificate_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_certifications_renewed_from_id_fkey"
            columns: ["renewed_from_id"]
            isOneToOne: false
            referencedRelation: "employee_certifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_certifications_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "training_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_clearances: {
        Row: {
          clearance_status: string
          cleared_by: string | null
          created_at: string
          employee_id: string
          has_open_custody: boolean
          id: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          clearance_status?: string
          cleared_by?: string | null
          created_at?: string
          employee_id: string
          has_open_custody?: boolean
          id?: string
          notes?: string | null
        }
        Update: {
          clearance_status?: string
          cleared_by?: string | null
          created_at?: string
          employee_id?: string
          has_open_custody?: boolean
          id?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_clearances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_clearances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_documents: {
        Row: {
          amount_iqd: number | null
          created_at: string
          created_by: string | null
          document_date: string
          document_number: string
          document_type: string
          effective_date: string | null
          employee_id: string
          file_name: string | null
          file_path: string | null
          file_size: number | null
          id: string
          issuing_authority: string | null
          mime_type: string | null
          notes: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_iqd?: number | null
          created_at?: string
          created_by?: string | null
          document_date: string
          document_number: string
          document_type: string
          effective_date?: string | null
          employee_id: string
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          issuing_authority?: string | null
          mime_type?: string | null
          notes?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          amount_iqd?: number | null
          created_at?: string
          created_by?: string | null
          document_date?: string
          document_number?: string
          document_type?: string
          effective_date?: string | null
          employee_id?: string
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          id?: string
          issuing_authority?: string | null
          mime_type?: string | null
          notes?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_goal_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event_type: string
          goal_id: string
          id: string
          new_values: Json | null
          old_values: Json | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          event_type: string
          goal_id: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          reason?: string | null
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event_type?: string
          goal_id?: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_goal_events_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "employee_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_goal_notifications: {
        Row: {
          body: string
          created_at: string
          goal_id: string
          id: string
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          goal_id: string
          id?: string
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          goal_id?: string
          id?: string
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_goal_notifications_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "employee_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_goal_steps: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string
          due_date: string | null
          goal_id: string
          id: string
          sort_order: number
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string
          due_date?: string | null
          goal_id: string
          id?: string
          sort_order?: number
          status?: string
          title: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string
          due_date?: string | null
          goal_id?: string
          id?: string
          sort_order?: number
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_goal_steps_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "employee_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_goal_updates: {
        Row: {
          actor_id: string
          completed_work: string | null
          created_at: string
          current_value: number | null
          goal_id: string
          help_requested: string | null
          id: string
          note: string | null
          obstacles: string | null
          progress_percent: number | null
          proof_storage_path: string | null
          remaining_work: string | null
          update_type: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string
          completed_work?: string | null
          created_at?: string
          current_value?: number | null
          goal_id: string
          help_requested?: string | null
          id?: string
          note?: string | null
          obstacles?: string | null
          progress_percent?: number | null
          proof_storage_path?: string | null
          remaining_work?: string | null
          update_type?: string
        }
        Update: {
          actor_id?: string
          completed_work?: string | null
          created_at?: string
          current_value?: number | null
          goal_id?: string
          help_requested?: string | null
          id?: string
          note?: string | null
          obstacles?: string | null
          progress_percent?: number | null
          proof_storage_path?: string | null
          remaining_work?: string | null
          update_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_goal_updates_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "employee_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_goals: {
        Row: {
          action_plan: string | null
          approved_at: string | null
          approved_by: string | null
          category: string
          completion_requested_at: string | null
          created_at: string
          created_by: string
          current_value: number | null
          department_id: string
          description: string | null
          desired_result: string | null
          due_date: string
          employee_id: string
          id: string
          manager_evaluation: string | null
          manager_feedback: string | null
          manager_note: string | null
          manager_rating: number | null
          priority: string
          proposal_original: Json | null
          proposal_reason: string | null
          reminder_days_before: number
          reminders_enabled: boolean
          start_date: string
          status: string
          success_metric: string | null
          support_needed: string | null
          target_value: number | null
          title: string
          tracking_frequency: string
          tracking_methods: string[]
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_plan?: string | null
          approved_at?: string | null
          approved_by?: string | null
          category?: string
          completion_requested_at?: string | null
          created_at?: string
          created_by?: string
          current_value?: number | null
          department_id: string
          description?: string | null
          desired_result?: string | null
          due_date: string
          employee_id: string
          id?: string
          manager_evaluation?: string | null
          manager_feedback?: string | null
          manager_note?: string | null
          manager_rating?: number | null
          priority?: string
          proposal_original?: Json | null
          proposal_reason?: string | null
          reminder_days_before?: number
          reminders_enabled?: boolean
          start_date?: string
          status?: string
          success_metric?: string | null
          support_needed?: string | null
          target_value?: number | null
          title: string
          tracking_frequency?: string
          tracking_methods?: string[]
          unit?: string | null
          updated_at?: string
        }
        Update: {
          action_plan?: string | null
          approved_at?: string | null
          approved_by?: string | null
          category?: string
          completion_requested_at?: string | null
          created_at?: string
          created_by?: string
          current_value?: number | null
          department_id?: string
          description?: string | null
          desired_result?: string | null
          due_date?: string
          employee_id?: string
          id?: string
          manager_evaluation?: string | null
          manager_feedback?: string | null
          manager_note?: string | null
          manager_rating?: number | null
          priority?: string
          proposal_original?: Json | null
          proposal_reason?: string | null
          reminder_days_before?: number
          reminders_enabled?: boolean
          start_date?: string
          status?: string
          success_metric?: string | null
          support_needed?: string | null
          target_value?: number | null
          title?: string
          tracking_frequency?: string
          tracking_methods?: string[]
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_goals_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_goals_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_goals_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_guidance_notes: {
        Row: {
          author_id: string
          content: string
          created_at: string
          department_id: string
          guidance_date: string
          id: string
          read_at: string | null
          target_employee_id: string
          target_user_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          content: string
          created_at?: string
          department_id: string
          guidance_date?: string
          id?: string
          read_at?: string | null
          target_employee_id: string
          target_user_id: string
          title: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          department_id?: string
          guidance_date?: string
          id?: string
          read_at?: string | null
          target_employee_id?: string
          target_user_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_guidance_notes_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_guidance_notes_target_employee_id_fkey"
            columns: ["target_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_guidance_notes_target_employee_id_fkey"
            columns: ["target_employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_id_cards: {
        Row: {
          card_no: string
          clearance_no_snapshot: string | null
          company_name: string
          company_slogan: string
          created_at: string
          department_snapshot: string | null
          employee_id: string
          employee_no_snapshot: string
          expires_at: string
          full_name_snapshot: string
          id: string
          issued_at: string
          issued_by: string | null
          notes: string | null
          phone_snapshot: string | null
          photo_path: string | null
          position_snapshot: string | null
          revoked_at: string | null
          revoked_reason: string | null
          security_clearance_id: string | null
          status: string
          updated_at: string
          verification_token: string
        }
        ComputedFields: never
        Insert: {
          card_no: string
          clearance_no_snapshot?: string | null
          company_name?: string
          company_slogan?: string
          created_at?: string
          department_snapshot?: string | null
          employee_id: string
          employee_no_snapshot: string
          expires_at: string
          full_name_snapshot: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          notes?: string | null
          phone_snapshot?: string | null
          photo_path?: string | null
          position_snapshot?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          security_clearance_id?: string | null
          status?: string
          updated_at?: string
          verification_token?: string
        }
        Update: {
          card_no?: string
          clearance_no_snapshot?: string | null
          company_name?: string
          company_slogan?: string
          created_at?: string
          department_snapshot?: string | null
          employee_id?: string
          employee_no_snapshot?: string
          expires_at?: string
          full_name_snapshot?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          notes?: string | null
          phone_snapshot?: string | null
          photo_path?: string | null
          position_snapshot?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          security_clearance_id?: string | null
          status?: string
          updated_at?: string
          verification_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_id_cards_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_id_cards_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_id_cards_security_clearance_id_fkey"
            columns: ["security_clearance_id"]
            isOneToOne: false
            referencedRelation: "security_clearances"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_inactivity_settings: {
        Row: {
          enabled: boolean
          id: boolean
          last_run_at: string | null
          last_run_count: number | null
          threshold_days: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
          last_run_at?: string | null
          last_run_count?: number | null
          threshold_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          id?: boolean
          last_run_at?: string | null
          last_run_count?: number | null
          threshold_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      employee_job_profiles: {
        Row: {
          authority: string
          created_at: string
          created_by: string
          department: string | null
          duties: string
          effective: string
          employee_id: string
          employee_name: string
          employee_number: string | null
          position: string
          purpose: string
          requirements: string
          supervisor: string
          version: number
        }
        ComputedFields: never
        Insert: {
          authority?: string
          created_at?: string
          created_by?: string
          department?: string | null
          duties: string
          effective: string
          employee_id: string
          employee_name: string
          employee_number?: string | null
          position: string
          purpose: string
          requirements?: string
          supervisor?: string
          version: number
        }
        Update: {
          authority?: string
          created_at?: string
          created_by?: string
          department?: string | null
          duties?: string
          effective?: string
          employee_id?: string
          employee_name?: string
          employee_number?: string | null
          position?: string
          purpose?: string
          requirements?: string
          supervisor?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "employee_job_profiles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_job_profiles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_monthly_evaluations: {
        Row: {
          created_at: string
          created_by: string
          employee_id: string
          evaluation_month: string
          id: string
          score: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          employee_id: string
          evaluation_month: string
          id?: string
          score: number
        }
        Update: {
          created_at?: string
          created_by?: string
          employee_id?: string
          evaluation_month?: string
          id?: string
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "employee_monthly_evaluations_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_monthly_evaluations_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_penalties: {
        Row: {
          created_at: string
          created_by: string | null
          deduction_amount: number
          employee_id: string | null
          employee_name: string
          executed_at: string | null
          executed_by: string | null
          id: string
          notes: string | null
          penalty_date: string
          penalty_type: string
          source_report_line_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          deduction_amount?: number
          employee_id?: string | null
          employee_name: string
          executed_at?: string | null
          executed_by?: string | null
          id?: string
          notes?: string | null
          penalty_date?: string
          penalty_type: string
          source_report_line_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          deduction_amount?: number
          employee_id?: string | null
          employee_name?: string
          executed_at?: string | null
          executed_by?: string | null
          id?: string
          notes?: string | null
          penalty_date?: string
          penalty_type?: string
          source_report_line_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_penalties_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_penalties_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_penalties_source_report_line_id_fkey"
            columns: ["source_report_line_id"]
            isOneToOne: false
            referencedRelation: "daily_workshop_report_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_report_history: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string
          created_at: string
          effective_date: string | null
          id: number
          source: string
          subject_id: string
          subject_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          actor_name: string
          created_at?: string
          effective_date?: string | null
          id?: never
          source: string
          subject_id: string
          subject_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          effective_date?: string | null
          id?: never
          source?: string
          subject_id?: string
          subject_name?: string
        }
        Relationships: []
      }
      employee_self_attendance_access: {
        Row: {
          allow_all_sites: boolean
          check_in_grace_hours: number
          employee_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          allow_all_sites?: boolean
          check_in_grace_hours?: number
          employee_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          allow_all_sites?: boolean
          check_in_grace_hours?: number
          employee_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_self_attendance_access_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_self_attendance_access_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_self_attendance_sites: {
        Row: {
          employee_id: string
          site_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          site_id: string
        }
        Update: {
          employee_id?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_self_attendance_sites_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_self_attendance_sites_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_self_attendance_sites_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_task_events: {
        Row: {
          actor_id: string | null
          actor_name: string | null
          created_at: string
          details: NonNullable<Json>
          event_type: string
          id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          details?: NonNullable<Json>
          event_type: string
          id?: string
          task_id: string
        }
        Update: {
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          details?: NonNullable<Json>
          event_type?: string
          id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_task_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "employee_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_task_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_effective_profiles"
            referencedColumns: ["task_id"]
          },
        ]
      }
      employee_tasks: {
        Row: {
          archived_at: string | null
          assignment_source: string
          closing_requirement: string
          completed_at: string | null
          completion_note: string | null
          created_at: string
          created_by: string
          delay_reason: string | null
          delay_reason_note: string | null
          department_id: string | null
          description: string | null
          due_date: string | null
          duration_minutes: number
          employee_id: string | null
          goal_id: string | null
          guidance_id: string | null
          id: string
          manager_note: string | null
          priority: string
          proof_link: string | null
          proof_note: string | null
          proof_result: string | null
          proof_storage_path: string | null
          require_review: boolean
          reviewed_at: string | null
          reviewed_by: string | null
          start_date: string | null
          started_at: string | null
          status: string
          submitted_for_review_at: string | null
          task_date: string
          task_type: string
          template_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          assignment_source?: string
          closing_requirement?: string
          completed_at?: string | null
          completion_note?: string | null
          created_at?: string
          created_by?: string
          delay_reason?: string | null
          delay_reason_note?: string | null
          department_id?: string | null
          description?: string | null
          due_date?: string | null
          duration_minutes?: number
          employee_id?: string | null
          goal_id?: string | null
          guidance_id?: string | null
          id?: string
          manager_note?: string | null
          priority?: string
          proof_link?: string | null
          proof_note?: string | null
          proof_result?: string | null
          proof_storage_path?: string | null
          require_review?: boolean
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_date?: string | null
          started_at?: string | null
          status?: string
          submitted_for_review_at?: string | null
          task_date?: string
          task_type?: string
          template_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          assignment_source?: string
          closing_requirement?: string
          completed_at?: string | null
          completion_note?: string | null
          created_at?: string
          created_by?: string
          delay_reason?: string | null
          delay_reason_note?: string | null
          department_id?: string | null
          description?: string | null
          due_date?: string | null
          duration_minutes?: number
          employee_id?: string | null
          goal_id?: string | null
          guidance_id?: string | null
          id?: string
          manager_note?: string | null
          priority?: string
          proof_link?: string | null
          proof_note?: string | null
          proof_result?: string | null
          proof_storage_path?: string | null
          require_review?: boolean
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_date?: string | null
          started_at?: string | null
          status?: string
          submitted_for_review_at?: string | null
          task_date?: string
          task_type?: string
          template_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_tasks_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_tasks_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_tasks_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_tasks_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "employee_goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_tasks_guidance_id_fkey"
            columns: ["guidance_id"]
            isOneToOne: false
            referencedRelation: "employee_guidance_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_tasks_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "team_task_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_travel: {
        Row: {
          cancelled: boolean
          created_at: string
          created_by: string
          destination: string
          employee_id: string
          ends: string | null
          id: string
          kind: string
          notes: string
          origin: string
          reference: string
          revision: number
          starts: string | null
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          cancelled?: boolean
          created_at?: string
          created_by?: string
          destination?: string
          employee_id: string
          ends?: string | null
          id?: string
          kind: string
          notes?: string
          origin?: string
          reference?: string
          revision?: number
          starts?: string | null
          updated_at?: string
          updated_by?: string
        }
        Update: {
          cancelled?: boolean
          created_at?: string
          created_by?: string
          destination?: string
          employee_id?: string
          ends?: string | null
          id?: string
          kind?: string
          notes?: string
          origin?: string
          reference?: string
          revision?: number
          starts?: string | null
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_travel_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_travel_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_weekly_schedules: {
        Row: {
          created_at: string
          created_by: string | null
          effective_from: string
          effective_until: string | null
          employee_id: string
          end_time: string
          grace_minutes: number
          id: string
          start_time: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_until?: string | null
          employee_id: string
          end_time: string
          grace_minutes?: number
          id?: string
          start_time: string
          weekday: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_until?: string | null
          employee_id?: string
          end_time?: string
          grace_minutes?: number
          id?: string
          start_time?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "employee_weekly_schedules_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_weekly_schedules_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          address: string | null
          appointment_decision: string | null
          appointment_decision_date: string | null
          attendance_device_id: string | null
          auto_inactivated_at: string | null
          bank_account: string | null
          bank_name: string | null
          base_salary: number | null
          basic_safety_course: string | null
          birth_date: string | null
          blood_type: string | null
          clearance_date: string | null
          contract_end_date: string | null
          contract_type: string | null
          course_nomination_date: string | null
          course_nomination_form: string | null
          created_at: string
          ctr_code: string | null
          cv_copy: string | null
          data_entry_by: string | null
          department_id: string | null
          department_name: string | null
          driving_license: string | null
          education: string | null
          email: string | null
          email_submission_date: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          employee_contract_nomination: string | null
          employee_import_data: NonNullable<Json>
          employee_no: string
          employment_form: string | null
          erp_no: string | null
          executive_guidance_follow_up: string | null
          executive_guidance_notes: string | null
          face_descriptor: Json | null
          face_enrolled_at: string | null
          face_enrolled_by: string | null
          full_name: string
          gender: string | null
          graduation_certificate: string | null
          hire_date: string | null
          iban: string | null
          id: string
          id_no: string | null
          identity_or_passport_number: string | null
          identity_residence_copy: string | null
          last_evaluation_date: string | null
          last_evaluation_score: string | null
          last_review_date: string | null
          last_review_notes: string | null
          last_working_day: string | null
          marital_status: string | null
          nationality: string | null
          nationality_number: string | null
          nomination_field: string | null
          notes: string | null
          notes_2: string | null
          paper_electronic_photos: string | null
          passport_copy: string | null
          passport_expiry: string | null
          passport_name: string | null
          passport_no: string | null
          pay_type: string
          phone1: string | null
          phone2: string | null
          policies_undertaking: string | null
          position: string | null
          privilege: number | null
          project: string | null
          residency_expiry: string | null
          residency_no: string | null
          rumaila_courses: string | null
          safety_passport_copy: string | null
          safety_passport_expiry: string | null
          safety_passport_no: string | null
          safety_passport_status: string | null
          salary_structure: string | null
          salary_type: string | null
          shift_id: string | null
          site_id: string | null
          social_security_addition_nomination: string | null
          social_security_contract_number: string | null
          status: Database["public"]["Enums"]["employee_status"]
          updated_at: string
          upload_notes: string | null
          visa_copy: string | null
          wage_rate_id: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          appointment_decision?: string | null
          appointment_decision_date?: string | null
          attendance_device_id?: string | null
          auto_inactivated_at?: string | null
          bank_account?: string | null
          bank_name?: string | null
          base_salary?: number | null
          basic_safety_course?: string | null
          birth_date?: string | null
          blood_type?: string | null
          clearance_date?: string | null
          contract_end_date?: string | null
          contract_type?: string | null
          course_nomination_date?: string | null
          course_nomination_form?: string | null
          created_at?: string
          ctr_code?: string | null
          cv_copy?: string | null
          data_entry_by?: string | null
          department_id?: string | null
          department_name?: string | null
          driving_license?: string | null
          education?: string | null
          email?: string | null
          email_submission_date?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          employee_contract_nomination?: string | null
          employee_import_data?: NonNullable<Json>
          employee_no: string
          employment_form?: string | null
          erp_no?: string | null
          executive_guidance_follow_up?: string | null
          executive_guidance_notes?: string | null
          face_descriptor?: Json | null
          face_enrolled_at?: string | null
          face_enrolled_by?: string | null
          full_name: string
          gender?: string | null
          graduation_certificate?: string | null
          hire_date?: string | null
          iban?: string | null
          id?: string
          id_no?: string | null
          identity_or_passport_number?: string | null
          identity_residence_copy?: string | null
          last_evaluation_date?: string | null
          last_evaluation_score?: string | null
          last_review_date?: string | null
          last_review_notes?: string | null
          last_working_day?: string | null
          marital_status?: string | null
          nationality?: string | null
          nationality_number?: string | null
          nomination_field?: string | null
          notes?: string | null
          notes_2?: string | null
          paper_electronic_photos?: string | null
          passport_copy?: string | null
          passport_expiry?: string | null
          passport_name?: string | null
          passport_no?: string | null
          pay_type?: string
          phone1?: string | null
          phone2?: string | null
          policies_undertaking?: string | null
          position?: string | null
          privilege?: number | null
          project?: string | null
          residency_expiry?: string | null
          residency_no?: string | null
          rumaila_courses?: string | null
          safety_passport_copy?: string | null
          safety_passport_expiry?: string | null
          safety_passport_no?: string | null
          safety_passport_status?: string | null
          salary_structure?: string | null
          salary_type?: string | null
          shift_id?: string | null
          site_id?: string | null
          social_security_addition_nomination?: string | null
          social_security_contract_number?: string | null
          status?: Database["public"]["Enums"]["employee_status"]
          updated_at?: string
          upload_notes?: string | null
          visa_copy?: string | null
          wage_rate_id?: string | null
        }
        Update: {
          address?: string | null
          appointment_decision?: string | null
          appointment_decision_date?: string | null
          attendance_device_id?: string | null
          auto_inactivated_at?: string | null
          bank_account?: string | null
          bank_name?: string | null
          base_salary?: number | null
          basic_safety_course?: string | null
          birth_date?: string | null
          blood_type?: string | null
          clearance_date?: string | null
          contract_end_date?: string | null
          contract_type?: string | null
          course_nomination_date?: string | null
          course_nomination_form?: string | null
          created_at?: string
          ctr_code?: string | null
          cv_copy?: string | null
          data_entry_by?: string | null
          department_id?: string | null
          department_name?: string | null
          driving_license?: string | null
          education?: string | null
          email?: string | null
          email_submission_date?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          employee_contract_nomination?: string | null
          employee_import_data?: NonNullable<Json>
          employee_no?: string
          employment_form?: string | null
          erp_no?: string | null
          executive_guidance_follow_up?: string | null
          executive_guidance_notes?: string | null
          face_descriptor?: Json | null
          face_enrolled_at?: string | null
          face_enrolled_by?: string | null
          full_name?: string
          gender?: string | null
          graduation_certificate?: string | null
          hire_date?: string | null
          iban?: string | null
          id?: string
          id_no?: string | null
          identity_or_passport_number?: string | null
          identity_residence_copy?: string | null
          last_evaluation_date?: string | null
          last_evaluation_score?: string | null
          last_review_date?: string | null
          last_review_notes?: string | null
          last_working_day?: string | null
          marital_status?: string | null
          nationality?: string | null
          nationality_number?: string | null
          nomination_field?: string | null
          notes?: string | null
          notes_2?: string | null
          paper_electronic_photos?: string | null
          passport_copy?: string | null
          passport_expiry?: string | null
          passport_name?: string | null
          passport_no?: string | null
          pay_type?: string
          phone1?: string | null
          phone2?: string | null
          policies_undertaking?: string | null
          position?: string | null
          privilege?: number | null
          project?: string | null
          residency_expiry?: string | null
          residency_no?: string | null
          rumaila_courses?: string | null
          safety_passport_copy?: string | null
          safety_passport_expiry?: string | null
          safety_passport_no?: string | null
          safety_passport_status?: string | null
          salary_structure?: string | null
          salary_type?: string | null
          shift_id?: string | null
          site_id?: string | null
          social_security_addition_nomination?: string | null
          social_security_contract_number?: string | null
          status?: Database["public"]["Enums"]["employee_status"]
          updated_at?: string
          upload_notes?: string | null
          visa_copy?: string | null
          wage_rate_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_wage_rate_id_fkey"
            columns: ["wage_rate_id"]
            isOneToOne: false
            referencedRelation: "wage_rates"
            referencedColumns: ["id"]
          },
        ]
      }
      erp_quality_changes: {
        Row: {
          actor_id: string | null
          changed_at: string
          current_value: NonNullable<Json>
          effective_date: string
          entity_id: string
          entity_kind: string
          id: number
          previous: Json | null
          specialty_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          changed_at?: string
          current_value: NonNullable<Json>
          effective_date: string
          entity_id: string
          entity_kind: string
          id?: never
          previous?: Json | null
          specialty_id: string
        }
        Update: {
          actor_id?: string | null
          changed_at?: string
          current_value?: NonNullable<Json>
          effective_date?: string
          entity_id?: string
          entity_kind?: string
          id?: never
          previous?: Json | null
          specialty_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "erp_quality_changes_specialty_id_fkey"
            columns: ["specialty_id"]
            isOneToOne: false
            referencedRelation: "report_catalog_items"
            referencedColumns: ["id"]
          },
        ]
      }
      form_events: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          form_id: string
          id: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          form_id: string
          id?: string
          note?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          form_id?: string
          id?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "form_events_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
        ]
      }
      form_field_history: {
        Row: {
          actor_id: string
          actor_name: string
          changed_at: string
          field_name: string
          form_id: string
          id: number
          new_value: Json | null
          old_value: Json | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          actor_name: string
          changed_at?: string
          field_name: string
          form_id: string
          id?: never
          new_value?: Json | null
          old_value?: Json | null
        }
        Update: {
          actor_id?: string
          actor_name?: string
          changed_at?: string
          field_name?: string
          form_id?: string
          id?: never
          new_value?: Json | null
          old_value?: Json | null
        }
        Relationships: []
      }
      form_links: {
        Row: {
          allow_print: boolean
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          is_active: boolean
          label: string | null
          locked_fields: string[]
          max_submissions: number | null
          prefill: NonNullable<Json>
          submissions_count: number
          template_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          allow_print?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          label?: string | null
          locked_fields?: string[]
          max_submissions?: number | null
          prefill?: NonNullable<Json>
          submissions_count?: number
          template_id: string
          token?: string
        }
        Update: {
          allow_print?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          label?: string | null
          locked_fields?: string[]
          max_submissions?: number | null
          prefill?: NonNullable<Json>
          submissions_count?: number
          template_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "form_links_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "form_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      form_role_assignments: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["form_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["form_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["form_role"]
          user_id?: string
        }
        Relationships: []
      }
      form_submissions: {
        Row: {
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          id: string
          link_id: string | null
          reference_code: string
          request_id: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          source: string
          status: string
          submitter_ip_hash: string | null
          template_id: string
          template_version: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data: NonNullable<Json>
          id?: string
          link_id?: string | null
          reference_code?: string
          request_id?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          status?: string
          submitter_ip_hash?: string | null
          template_id: string
          template_version: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          link_id?: string | null
          reference_code?: string
          request_id?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          source?: string
          status?: string
          submitter_ip_hash?: string | null
          template_id?: string
          template_version?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "form_submissions_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "form_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "form_submissions_template_id_template_version_fkey"
            columns: ["template_id", "template_version"]
            isOneToOne: false
            referencedRelation: "form_template_versions"
            referencedColumns: ["template_id", "version"]
          },
        ]
      }
      form_template_versions: {
        Row: {
          code: string
          schema: NonNullable<Json>
          template_id: string
          title_ar: string
          version: number
        }
        ComputedFields: never
        Insert: {
          code: string
          schema: NonNullable<Json>
          template_id: string
          title_ar: string
          version: number
        }
        Update: {
          code?: string
          schema?: NonNullable<Json>
          template_id?: string
          title_ar?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "form_template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "form_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      form_templates: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          schema: NonNullable<Json>
          title_ar: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          schema: NonNullable<Json>
          title_ar: string
          updated_at?: string
          version?: number
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          schema?: NonNullable<Json>
          title_ar?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      forms: {
        Row: {
          ceo_approved_at: string | null
          ceo_approved_by: string | null
          check_in: string | null
          check_out: string | null
          created_at: string
          created_by: string | null
          day_status: Database["public"]["Enums"]["day_status"] | null
          department_id: string | null
          employee_id: string
          executed_at: string | null
          executed_by: string | null
          form_no: number
          id: string
          kind: Database["public"]["Enums"]["form_kind"]
          leave_days: number
          leave_end_date: string | null
          leave_type_id: string | null
          manager_approved_at: string | null
          manager_approved_by: string | null
          overtime_hours: number
          print_layout: string
          reason: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          status: Database["public"]["Enums"]["form_status"]
          target_department_id: string | null
          updated_at: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          ceo_approved_at?: string | null
          ceo_approved_by?: string | null
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          created_by?: string | null
          day_status?: Database["public"]["Enums"]["day_status"] | null
          department_id?: string | null
          employee_id: string
          executed_at?: string | null
          executed_by?: string | null
          form_no?: number
          id?: string
          kind?: Database["public"]["Enums"]["form_kind"]
          leave_days?: number
          leave_end_date?: string | null
          leave_type_id?: string | null
          manager_approved_at?: string | null
          manager_approved_by?: string | null
          overtime_hours?: number
          print_layout?: string
          reason: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          status?: Database["public"]["Enums"]["form_status"]
          target_department_id?: string | null
          updated_at?: string
          work_date: string
        }
        Update: {
          ceo_approved_at?: string | null
          ceo_approved_by?: string | null
          check_in?: string | null
          check_out?: string | null
          created_at?: string
          created_by?: string | null
          day_status?: Database["public"]["Enums"]["day_status"] | null
          department_id?: string | null
          employee_id?: string
          executed_at?: string | null
          executed_by?: string | null
          form_no?: number
          id?: string
          kind?: Database["public"]["Enums"]["form_kind"]
          leave_days?: number
          leave_end_date?: string | null
          leave_type_id?: string | null
          manager_approved_at?: string | null
          manager_approved_by?: string | null
          overtime_hours?: number
          print_layout?: string
          reason?: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          status?: Database["public"]["Enums"]["form_status"]
          target_department_id?: string | null
          updated_at?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "forms_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forms_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forms_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forms_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forms_target_department_id_fkey"
            columns: ["target_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      gamification_badges: {
        Row: {
          awarded_at: string
          awarded_by: string | null
          badge_type: string
          id: string
          incentive_iqd: number
          notes: string | null
          period_month: string
          salary_addition_id: string | null
          target_id: string
          target_name: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          awarded_at?: string
          awarded_by?: string | null
          badge_type: string
          id?: string
          incentive_iqd?: number
          notes?: string | null
          period_month: string
          salary_addition_id?: string | null
          target_id: string
          target_name: string
          target_type: string
        }
        Update: {
          awarded_at?: string
          awarded_by?: string | null
          badge_type?: string
          id?: string
          incentive_iqd?: number
          notes?: string | null
          period_month?: string
          salary_addition_id?: string | null
          target_id?: string
          target_name?: string
          target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "gamification_badges_awarded_by_fkey"
            columns: ["awarded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gamification_badges_salary_addition_id_fkey"
            columns: ["salary_addition_id"]
            isOneToOne: false
            referencedRelation: "salary_additions"
            referencedColumns: ["id"]
          },
        ]
      }
      hired_employee_links: {
        Row: {
          employee_id: string
          linked_at: string
          linked_by: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          linked_at?: string
          linked_by?: string
          request_id: string
        }
        Update: {
          employee_id?: string
          linked_at?: string
          linked_by?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hired_employee_links_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hired_employee_links_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hired_employee_links_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "hiring_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      hiring_requests: {
        Row: {
          candidate_name: string
          certificates: string[]
          created_at: string
          created_by: string
          decided_at: string | null
          decided_by: string | null
          details: string
          has_passport: boolean
          id: string
          job_title: string
          phone: string
          status: string
        }
        ComputedFields: never
        Insert: {
          candidate_name: string
          certificates?: string[]
          created_at?: string
          created_by?: string
          decided_at?: string | null
          decided_by?: string | null
          details?: string
          has_passport?: boolean
          id?: string
          job_title: string
          phone: string
          status?: string
        }
        Update: {
          candidate_name?: string
          certificates?: string[]
          created_at?: string
          created_by?: string
          decided_at?: string | null
          decided_by?: string | null
          details?: string
          has_passport?: boolean
          id?: string
          job_title?: string
          phone?: string
          status?: string
        }
        Relationships: []
      }
      hse_memberships: {
        Row: {
          active: boolean
          area: string
          created_at: string
          employee_id: string
          id: string
          role: string
          site_id: string | null
          team_leader_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          area?: string
          created_at?: string
          employee_id: string
          id?: string
          role: string
          site_id?: string | null
          team_leader_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          active?: boolean
          area?: string
          created_at?: string
          employee_id?: string
          id?: string
          role?: string
          site_id?: string | null
          team_leader_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hse_memberships_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_memberships_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_memberships_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_memberships_team_leader_id_fkey"
            columns: ["team_leader_id"]
            isOneToOne: false
            referencedRelation: "hse_memberships"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_report_attachments: {
        Row: {
          created_at: string
          created_by: string
          file_name: string
          id: string
          report_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          file_name: string
          id?: string
          report_id: string
          storage_path: string
        }
        Update: {
          created_at?: string
          created_by?: string
          file_name?: string
          id?: string
          report_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "hse_report_attachments_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "hse_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_report_items: {
        Row: {
          corrective_action: string | null
          created_at: string
          id: string
          issue_description: string | null
          item_key: string
          item_label: string
          report_id: string
          result: string
        }
        ComputedFields: never
        Insert: {
          corrective_action?: string | null
          created_at?: string
          id?: string
          issue_description?: string | null
          item_key: string
          item_label: string
          report_id: string
          result: string
        }
        Update: {
          corrective_action?: string | null
          created_at?: string
          id?: string
          issue_description?: string | null
          item_key?: string
          item_label?: string
          report_id?: string
          result?: string
        }
        Relationships: [
          {
            foreignKeyName: "hse_report_items_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "hse_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_report_template_items: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          department_id: string
          id: string
          item_key: string
          item_label: string
          report_kind: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          department_id: string
          id?: string
          item_key: string
          item_label: string
          report_kind: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          department_id?: string
          id?: string
          item_key?: string
          item_label?: string
          report_kind?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "hse_report_template_items_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_reports: {
        Row: {
          created_at: string
          created_by: string
          department_id: string | null
          employee_id: string
          id: string
          notes: string | null
          permit_count: number
          report_kind: string
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          shift: string
          site_id: string
          status: string
          updated_at: string
          work_date: string
          workforce_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          department_id?: string | null
          employee_id: string
          id?: string
          notes?: string | null
          permit_count?: number
          report_kind: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shift: string
          site_id: string
          status?: string
          updated_at?: string
          work_date?: string
          workforce_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          department_id?: string | null
          employee_id?: string
          id?: string
          notes?: string | null
          permit_count?: number
          report_kind?: string
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shift?: string
          site_id?: string
          status?: string
          updated_at?: string
          work_date?: string
          workforce_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "hse_reports_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_reports_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_reports_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_reports_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_risks: {
        Row: {
          assigned_employee_id: string | null
          closure_note: string | null
          due_date: string | null
          id: string
          report_item_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_employee_id?: string | null
          closure_note?: string | null
          due_date?: string | null
          id?: string
          report_item_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assigned_employee_id?: string | null
          closure_note?: string | null
          due_date?: string | null
          id?: string
          report_item_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hse_risks_assigned_employee_id_fkey"
            columns: ["assigned_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_risks_assigned_employee_id_fkey"
            columns: ["assigned_employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_risks_report_item_id_fkey"
            columns: ["report_item_id"]
            isOneToOne: true
            referencedRelation: "hse_report_items"
            referencedColumns: ["id"]
          },
        ]
      }
      hse_score_events: {
        Row: {
          created_at: string
          created_by: string
          employee_id: string
          id: string
          points: number
          reason: string
          score_month: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          employee_id: string
          id?: string
          points: number
          reason: string
          score_month: string
        }
        Update: {
          created_at?: string
          created_by?: string
          employee_id?: string
          id?: string
          points?: number
          reason?: string
          score_month?: string
        }
        Relationships: [
          {
            foreignKeyName: "hse_score_events_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hse_score_events_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_day_people: {
        Row: {
          current_entry: boolean
          decision_id: number
          employee_id: string
          operating_day: string
          site_id: string
          specialty_id: string
        }
        ComputedFields: never
        Insert: {
          current_entry?: boolean
          decision_id: number
          employee_id: string
          operating_day: string
          site_id: string
          specialty_id: string
        }
        Update: {
          current_entry?: boolean
          decision_id?: number
          employee_id?: string
          operating_day?: string
          site_id?: string
          specialty_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_day_people_decision_id_operating_day_site_id_fkey"
            columns: ["decision_id", "operating_day", "site_id"]
            isOneToOne: false
            referencedRelation: "inventory_roster_decisions"
            referencedColumns: ["decision_id", "operating_day", "site_id"]
          },
        ]
      }
      inventory_roster_decisions: {
        Row: {
          decision_id: number
          operating_day: string
          site_id: string
        }
        ComputedFields: never
        Insert: {
          decision_id: number
          operating_day: string
          site_id: string
        }
        Update: {
          decision_id?: number
          operating_day?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_roster_decisions_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: true
            referencedRelation: "daily_inventory_decisions"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_balance_transactions: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          effective_year: number
          employee_id: string
          id: string
          leave_type_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string
          effective_year: number
          employee_id: string
          id?: string
          leave_type_id: string
          reason: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          effective_year?: number
          employee_id?: string
          id?: string
          leave_type_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_balance_transactions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balance_transactions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_balance_transactions_leave_type_id_fkey"
            columns: ["leave_type_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_settings: {
        Row: {
          annual_allowance_days: number
          id: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          annual_allowance_days?: number
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          annual_allowance_days?: number
          id?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      leave_types: {
        Row: {
          annual_allowance_days: number | null
          carryover_cap_days: number
          code: string
          count_non_working_days: boolean
          created_at: string
          id: string
          is_active: boolean
          is_paid: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annual_allowance_days?: number | null
          carryover_cap_days?: number
          code: string
          count_non_working_days?: boolean
          created_at?: string
          id?: string
          is_active?: boolean
          is_paid?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          annual_allowance_days?: number | null
          carryover_cap_days?: number
          code?: string
          count_non_working_days?: boolean
          created_at?: string
          id?: string
          is_active?: boolean
          is_paid?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      machinery: {
        Row: {
          asset_number: string | null
          ato_expiry: string | null
          ato_status: string | null
          category: string | null
          code: string
          color: string | null
          created_at: string
          current_hours: number
          current_odometer: number
          daily_rent: number
          document_days_remaining: string | null
          document_status: string | null
          driver_daily_cost: number
          driver_name: string | null
          extra_hourly_rate: number
          id: string
          model: string | null
          name: string
          notes: string | null
          owner_name: string | null
          plate_no: string | null
          requires_ato: boolean
          security_permit_expiry: string | null
          security_permit_no: string | null
          security_permit_status: string | null
          source_row: number | null
          status: string
          updated_at: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          asset_number?: string | null
          ato_expiry?: string | null
          ato_status?: string | null
          category?: string | null
          code: string
          color?: string | null
          created_at?: string
          current_hours?: number
          current_odometer?: number
          daily_rent?: number
          document_days_remaining?: string | null
          document_status?: string | null
          driver_daily_cost?: number
          driver_name?: string | null
          extra_hourly_rate?: number
          id?: string
          model?: string | null
          name: string
          notes?: string | null
          owner_name?: string | null
          plate_no?: string | null
          requires_ato?: boolean
          security_permit_expiry?: string | null
          security_permit_no?: string | null
          security_permit_status?: string | null
          source_row?: number | null
          status?: string
          updated_at?: string
          year?: number | null
        }
        Update: {
          asset_number?: string | null
          ato_expiry?: string | null
          ato_status?: string | null
          category?: string | null
          code?: string
          color?: string | null
          created_at?: string
          current_hours?: number
          current_odometer?: number
          daily_rent?: number
          document_days_remaining?: string | null
          document_status?: string | null
          driver_daily_cost?: number
          driver_name?: string | null
          extra_hourly_rate?: number
          id?: string
          model?: string | null
          name?: string
          notes?: string | null
          owner_name?: string | null
          plate_no?: string | null
          requires_ato?: boolean
          security_permit_expiry?: string | null
          security_permit_no?: string | null
          security_permit_status?: string | null
          source_row?: number | null
          status?: string
          updated_at?: string
          year?: number | null
        }
        Relationships: []
      }
      machinery_monthly_operations: {
        Row: {
          created_at: string
          id: string
          machinery_id: string
          month: string
          notes: string | null
          operating_dates: string[]
          operating_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          machinery_id: string
          month: string
          notes?: string | null
          operating_dates?: string[]
          operating_days?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          machinery_id?: string
          month?: string
          notes?: string | null
          operating_dates?: string[]
          operating_days?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "machinery_monthly_operations_machinery_id_fkey"
            columns: ["machinery_id"]
            isOneToOne: false
            referencedRelation: "machinery"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_record_attachments: {
        Row: {
          created_at: string
          file_path: string | null
          file_type: string | null
          file_url: string
          id: string
          record_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_path?: string | null
          file_type?: string | null
          file_url: string
          id?: string
          record_id: string
        }
        Update: {
          created_at?: string
          file_path?: string | null
          file_type?: string | null
          file_url?: string
          id?: string
          record_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_record_attachments_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "maintenance_records"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_record_parts: {
        Row: {
          created_at: string
          id: string
          line_total: number
          notes: string | null
          part_name: string
          quantity: number
          record_id: string
          unit_cost: number
          warehouse_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          line_total?: number
          notes?: string | null
          part_name: string
          quantity?: number
          record_id: string
          unit_cost?: number
          warehouse_item_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          line_total?: number
          notes?: string | null
          part_name?: string
          quantity?: number
          record_id?: string
          unit_cost?: number
          warehouse_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_record_parts_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "maintenance_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_record_parts_warehouse_item_id_fkey"
            columns: ["warehouse_item_id"]
            isOneToOne: false
            referencedRelation: "warehouse_items"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_records: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          entity_name: string | null
          equipment_id: string | null
          hours_reading: number | null
          id: string
          labor_cost: number
          machinery_id: string | null
          maintenance_date: string
          maintenance_type_id: string | null
          maintenance_type_name: string | null
          next_maintenance_date: string | null
          notes: string | null
          odometer_reading: number | null
          parts_total: number
          record_no: string
          record_type: string
          status: string
          technician: string | null
          total_cost: number
          updated_at: string
          vehicle_id: string | null
          workshop_id: string | null
          workshop_name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          entity_name?: string | null
          equipment_id?: string | null
          hours_reading?: number | null
          id?: string
          labor_cost?: number
          machinery_id?: string | null
          maintenance_date?: string
          maintenance_type_id?: string | null
          maintenance_type_name?: string | null
          next_maintenance_date?: string | null
          notes?: string | null
          odometer_reading?: number | null
          parts_total?: number
          record_no: string
          record_type: string
          status?: string
          technician?: string | null
          total_cost?: number
          updated_at?: string
          vehicle_id?: string | null
          workshop_id?: string | null
          workshop_name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          entity_name?: string | null
          equipment_id?: string | null
          hours_reading?: number | null
          id?: string
          labor_cost?: number
          machinery_id?: string | null
          maintenance_date?: string
          maintenance_type_id?: string | null
          maintenance_type_name?: string | null
          next_maintenance_date?: string | null
          notes?: string | null
          odometer_reading?: number | null
          parts_total?: number
          record_no?: string
          record_type?: string
          status?: string
          technician?: string | null
          total_cost?: number
          updated_at?: string
          vehicle_id?: string | null
          workshop_id?: string | null
          workshop_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_records_equipment_id_fkey"
            columns: ["equipment_id"]
            isOneToOne: false
            referencedRelation: "warehouse_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_records_machinery_id_fkey"
            columns: ["machinery_id"]
            isOneToOne: false
            referencedRelation: "machinery"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_records_maintenance_type_id_fkey"
            columns: ["maintenance_type_id"]
            isOneToOne: false
            referencedRelation: "maintenance_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_records_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_records_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "maintenance_workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_types: {
        Row: {
          category: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          category?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: []
      }
      maintenance_workshops: {
        Row: {
          address: string | null
          created_at: string
          id: string
          is_active: boolean
          kind: string
          name: string
          notes: string | null
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          name: string
          notes?: string | null
          phone?: string | null
        }
        Update: {
          address?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          notes?: string | null
          phone?: string | null
        }
        Relationships: []
      }
      material_delivery_events: {
        Row: {
          actor: string
          dispatched_id: string | null
          happened_at: string
          qty: number
          source_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          dispatched_id?: string | null
          happened_at?: string
          qty: number
          source_id: string
          token: string
        }
        Update: {
          actor?: string
          dispatched_id?: string | null
          happened_at?: string
          qty?: number
          source_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_delivery_events_dispatched_id_fkey"
            columns: ["dispatched_id"]
            isOneToOne: true
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_delivery_events_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
        ]
      }
      material_delivery_scope: {
        Row: {
          request_id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          request_id: string
          started_at?: string
        }
        Update: {
          request_id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_delivery_scope_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "material_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      material_procurement_batch_items: {
        Row: {
          batch_id: string
          created_at: string
          id: string
          not_purchased_reason: string | null
          purchased_qty: number
          request_item_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          created_at?: string
          id?: string
          not_purchased_reason?: string | null
          purchased_qty?: number
          request_item_id: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          id?: string
          not_purchased_reason?: string | null
          purchased_qty?: number
          request_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_procurement_batch_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "material_procurement_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_procurement_batch_items_request_item_id_fkey"
            columns: ["request_item_id"]
            isOneToOne: false
            referencedRelation: "material_request_items"
            referencedColumns: ["id"]
          },
        ]
      }
      material_procurement_batches: {
        Row: {
          created_at: string
          created_by: string
          document_number: string | null
          id: string
          notes: string | null
          purchase_date: string
          request_id: string
          sent_at: string | null
          status: string
          supplier: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          document_number?: string | null
          id?: string
          notes?: string | null
          purchase_date?: string
          request_id: string
          sent_at?: string | null
          status?: string
          supplier: string
        }
        Update: {
          created_at?: string
          created_by?: string
          document_number?: string | null
          id?: string
          notes?: string | null
          purchase_date?: string
          request_id?: string
          sent_at?: string | null
          status?: string
          supplier?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_procurement_batches_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "material_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      material_request_counters: {
        Row: {
          last_value: number
          request_type: string
          request_year: number
        }
        ComputedFields: never
        Insert: {
          last_value?: number
          request_type: string
          request_year: number
        }
        Update: {
          last_value?: number
          request_type?: string
          request_year?: number
        }
        Relationships: []
      }
      material_request_events: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          id: string
          new_value: Json | null
          note: string | null
          old_value: Json | null
          request_id: string
          request_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          id?: string
          new_value?: Json | null
          note?: string | null
          old_value?: Json | null
          request_id: string
          request_item_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          id?: string
          new_value?: Json | null
          note?: string | null
          old_value?: Json | null
          request_id?: string
          request_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "material_request_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "material_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_request_events_request_item_id_fkey"
            columns: ["request_item_id"]
            isOneToOne: false
            referencedRelation: "material_request_items"
            referencedColumns: ["id"]
          },
        ]
      }
      material_request_items: {
        Row: {
          allocation_reason: string | null
          created_at: string
          id: string
          is_new_item: boolean
          is_removed: boolean
          issue_qty: number
          item_name: string
          not_purchased_reason: string | null
          original_qty: number
          planning_approved_qty: number | null
          planning_note: string | null
          purchase_qty: number
          purchased_qty: number
          received_qty: number
          request_id: string
          requested_qty: number
          source_warehouse_id: string | null
          specifications: string | null
          status: string
          unit: string
          updated_at: string
          warehouse_available_qty: number
          warehouse_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          allocation_reason?: string | null
          created_at?: string
          id?: string
          is_new_item?: boolean
          is_removed?: boolean
          issue_qty?: number
          item_name: string
          not_purchased_reason?: string | null
          original_qty: number
          planning_approved_qty?: number | null
          planning_note?: string | null
          purchase_qty?: number
          purchased_qty?: number
          received_qty?: number
          request_id: string
          requested_qty: number
          source_warehouse_id?: string | null
          specifications?: string | null
          status?: string
          unit: string
          updated_at?: string
          warehouse_available_qty?: number
          warehouse_item_id?: string | null
        }
        Update: {
          allocation_reason?: string | null
          created_at?: string
          id?: string
          is_new_item?: boolean
          is_removed?: boolean
          issue_qty?: number
          item_name?: string
          not_purchased_reason?: string | null
          original_qty?: number
          planning_approved_qty?: number | null
          planning_note?: string | null
          purchase_qty?: number
          purchased_qty?: number
          received_qty?: number
          request_id?: string
          requested_qty?: number
          source_warehouse_id?: string | null
          specifications?: string | null
          status?: string
          unit?: string
          updated_at?: string
          warehouse_available_qty?: number
          warehouse_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "material_request_items_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "material_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_request_items_source_warehouse_id_fkey"
            columns: ["source_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_request_items_warehouse_item_id_fkey"
            columns: ["warehouse_item_id"]
            isOneToOne: false
            referencedRelation: "warehouse_items"
            referencedColumns: ["id"]
          },
        ]
      }
      material_request_receipt_items: {
        Row: {
          batch_item_id: string
          created_at: string
          did_not_arrive: boolean
          exclusion_approved_by: string | null
          exclusion_reason: string | null
          id: string
          receipt_id: string
          received_qty: number
          request_item_id: string
          serial_notes: string | null
          shortage_reason: string | null
          warehouse_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          batch_item_id: string
          created_at?: string
          did_not_arrive?: boolean
          exclusion_approved_by?: string | null
          exclusion_reason?: string | null
          id?: string
          receipt_id: string
          received_qty?: number
          request_item_id: string
          serial_notes?: string | null
          shortage_reason?: string | null
          warehouse_item_id?: string | null
        }
        Update: {
          batch_item_id?: string
          created_at?: string
          did_not_arrive?: boolean
          exclusion_approved_by?: string | null
          exclusion_reason?: string | null
          id?: string
          receipt_id?: string
          received_qty?: number
          request_item_id?: string
          serial_notes?: string | null
          shortage_reason?: string | null
          warehouse_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "material_request_receipt_items_batch_item_id_fkey"
            columns: ["batch_item_id"]
            isOneToOne: false
            referencedRelation: "material_procurement_batch_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_request_receipt_items_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "material_request_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_request_receipt_items_request_item_id_fkey"
            columns: ["request_item_id"]
            isOneToOne: false
            referencedRelation: "material_request_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_request_receipt_items_warehouse_item_id_fkey"
            columns: ["warehouse_item_id"]
            isOneToOne: false
            referencedRelation: "warehouse_items"
            referencedColumns: ["id"]
          },
        ]
      }
      material_request_receipts: {
        Row: {
          batch_id: string
          id: string
          idempotency_key: string
          notes: string | null
          received_at: string
          received_by: string
          request_id: string
          warehouse_id: string | null
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          id?: string
          idempotency_key: string
          notes?: string | null
          received_at?: string
          received_by: string
          request_id: string
          warehouse_id?: string | null
        }
        Update: {
          batch_id?: string
          id?: string
          idempotency_key?: string
          notes?: string | null
          received_at?: string
          received_by?: string
          request_id?: string
          warehouse_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "material_request_receipts_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "material_procurement_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_request_receipts_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "material_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_request_receipts_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      material_requests: {
        Row: {
          close_reason: string | null
          closed_from_status: string | null
          created_at: string
          created_by: string
          department_id: string
          id: string
          need_by_date: string | null
          reason: string
          request_number: string
          request_type: string
          site_id: string
          status: string
          submitted_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          close_reason?: string | null
          closed_from_status?: string | null
          created_at?: string
          created_by: string
          department_id: string
          id?: string
          need_by_date?: string | null
          reason?: string
          request_number: string
          request_type: string
          site_id: string
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Update: {
          close_reason?: string | null
          closed_from_status?: string | null
          created_at?: string
          created_by?: string
          department_id?: string
          id?: string
          need_by_date?: string | null
          reason?: string
          request_number?: string
          request_type?: string
          site_id?: string
          status?: string
          submitted_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_requests_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_requests_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      mobile_device_sync_keys: {
        Row: {
          device_id: string
          expires_at: string
          key_hash: string
          operator_id: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          device_id: string
          expires_at: string
          key_hash: string
          operator_id: string
          revoked_at?: string | null
        }
        Update: {
          device_id?: string
          expires_at?: string
          key_hash?: string
          operator_id?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mobile_device_sync_keys_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      movement_archive_settings: {
        Row: {
          enabled: boolean
          id: boolean
          last_attendance_count: number
          last_device_count: number
          last_run_at: string | null
          retention_days: number
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
          last_attendance_count?: number
          last_device_count?: number
          last_run_at?: string | null
          retention_days?: number
        }
        Update: {
          enabled?: boolean
          id?: boolean
          last_attendance_count?: number
          last_device_count?: number
          last_run_at?: string | null
          retention_days?: number
        }
        Relationships: []
      }
      navigation_settings: {
        Row: {
          assignments: NonNullable<Json>
          id: string
          labels: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          assignments?: NonNullable<Json>
          id: string
          labels?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assignments?: NonNullable<Json>
          id?: string
          labels?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      operational_anomalies: {
        Row: {
          anomaly_type: string
          created_at: string
          details: NonNullable<Json>
          entity_id: string
          entity_name: string | null
          entity_type: string
          id: string
          is_resolved: boolean
          resolution_notes: string | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string
        }
        ComputedFields: never
        Insert: {
          anomaly_type: string
          created_at?: string
          details?: NonNullable<Json>
          entity_id: string
          entity_name?: string | null
          entity_type: string
          id?: string
          is_resolved?: boolean
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity: string
        }
        Update: {
          anomaly_type?: string
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string
          entity_name?: string | null
          entity_type?: string
          id?: string
          is_resolved?: boolean
          resolution_notes?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
        }
        Relationships: []
      }
      payroll_employee_wage_repair_audit: {
        Row: {
          employee_id: string
          new_pay_type: string | null
          new_wage_rate_id: string | null
          previous_pay_type: string | null
          previous_wage_rate_id: string | null
          repaired_at: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          new_pay_type?: string | null
          new_wage_rate_id?: string | null
          previous_pay_type?: string | null
          previous_wage_rate_id?: string | null
          repaired_at?: string
        }
        Update: {
          employee_id?: string
          new_pay_type?: string | null
          new_wage_rate_id?: string | null
          previous_pay_type?: string | null
          previous_wage_rate_id?: string | null
          repaired_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_employee_wage_repair_audit_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_employee_wage_repair_audit_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_recalculation_audit: {
        Row: {
          actor_id: string | null
          completed: boolean
          created_at: string
          id: string
          previous_lines: NonNullable<Json>
          previous_run: NonNullable<Json>
          run_id: string
          transaction_id: number
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          completed?: boolean
          created_at?: string
          id?: string
          previous_lines: NonNullable<Json>
          previous_run: NonNullable<Json>
          run_id: string
          transaction_id: number
        }
        Update: {
          actor_id?: string | null
          completed?: boolean
          created_at?: string
          id?: string
          previous_lines?: NonNullable<Json>
          previous_run?: NonNullable<Json>
          run_id?: string
          transaction_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "payroll_recalculation_audit_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_run_lines: {
        Row: {
          additions_amount: number
          advance_deduction: number
          base_amount: number
          calculation_snapshot: NonNullable<Json>
          created_at: string
          deductions_amount: number
          employee_id: string
          id: string
          net_amount: number
          overtime_amount: number
          overtime_hours: number
          payroll_run_id: string
        }
        ComputedFields: never
        Insert: {
          additions_amount?: number
          advance_deduction?: number
          base_amount?: number
          calculation_snapshot?: NonNullable<Json>
          created_at?: string
          deductions_amount?: number
          employee_id: string
          id?: string
          net_amount?: number
          overtime_amount?: number
          overtime_hours?: number
          payroll_run_id: string
        }
        Update: {
          additions_amount?: number
          advance_deduction?: number
          base_amount?: number
          calculation_snapshot?: NonNullable<Json>
          created_at?: string
          deductions_amount?: number
          employee_id?: string
          id?: string
          net_amount?: number
          overtime_amount?: number
          overtime_hours?: number
          payroll_run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_run_lines_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_run_lines_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_run_lines_payroll_run_id_fkey"
            columns: ["payroll_run_id"]
            isOneToOne: false
            referencedRelation: "payroll_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      payroll_runs: {
        Row: {
          approved_by: string | null
          created_at: string
          created_by: string | null
          id: string
          month: string
          paid_at: string | null
          paid_by: string | null
          payment_method: string | null
          payment_reference: string | null
          reviewed_by: string | null
          status: string
          total_amount: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          month: string
          paid_at?: string | null
          paid_by?: string | null
          payment_method?: string | null
          payment_reference?: string | null
          reviewed_by?: string | null
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          month?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_method?: string | null
          payment_reference?: string | null
          reviewed_by?: string | null
          status?: string
          total_amount?: number
          updated_at?: string
        }
        Relationships: []
      }
      payroll_slip_reports: {
        Row: {
          generated_at: string
          generated_by: string | null
          month: string
          revision: string
          rows: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          generated_at?: string
          generated_by?: string | null
          month: string
          revision?: string
          rows: NonNullable<Json>
        }
        Update: {
          generated_at?: string
          generated_by?: string | null
          month?: string
          revision?: string
          rows?: NonNullable<Json>
        }
        Relationships: []
      }
      personnel_archive: {
        Row: {
          category: string | null
          created_at: string
          created_by: string
          employee_id: string | null
          folder_id: string | null
          id: string
          issued: string
          kind: string
          notes: string | null
          number: string | null
          path: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          created_by?: string
          employee_id?: string | null
          folder_id?: string | null
          id?: string
          issued?: string
          kind: string
          notes?: string | null
          number?: string | null
          path?: string | null
          title: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by?: string
          employee_id?: string | null
          folder_id?: string | null
          id?: string
          issued?: string
          kind?: string
          notes?: string | null
          number?: string | null
          path?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_archive_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_archive_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_archive_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "personnel_archive"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_file_events: {
        Row: {
          actor: string
          confirmed: boolean
          employee_id: string
          id: number
          medium: string
          recorded_at: string
        }
        ComputedFields: never
        Insert: {
          actor?: string
          confirmed: boolean
          employee_id: string
          id?: never
          medium: string
          recorded_at?: string
        }
        Update: {
          actor?: string
          confirmed?: boolean
          employee_id?: string
          id?: never
          medium?: string
          recorded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_file_events_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_file_events_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_required_courses: {
        Row: {
          course_type_id: string
          created_at: string
          created_by: string
          specialty_id: string
        }
        ComputedFields: never
        Insert: {
          course_type_id: string
          created_at?: string
          created_by?: string
          specialty_id: string
        }
        Update: {
          course_type_id?: string
          created_at?: string
          created_by?: string
          specialty_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_required_courses_course_type_id_fkey"
            columns: ["course_type_id"]
            isOneToOne: false
            referencedRelation: "training_course_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_required_courses_specialty_id_fkey"
            columns: ["specialty_id"]
            isOneToOne: false
            referencedRelation: "report_catalog_items"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_staff_changes: {
        Row: {
          actor: string
          changed_at: string
          id: number
          next_staff: Json | null
          plan_id: string
          previous_staff: Json | null
        }
        ComputedFields: never
        Insert: {
          actor: string
          changed_at?: string
          id?: never
          next_staff?: Json | null
          plan_id: string
          previous_staff?: Json | null
        }
        Update: {
          actor?: string
          changed_at?: string
          id?: never
          next_staff?: Json | null
          plan_id?: string
          previous_staff?: Json | null
        }
        Relationships: []
      }
      plan_staffing_permissions: {
        Row: {
          can_approve: boolean
          can_request: boolean
          can_staff_all: boolean
          specialties: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_approve?: boolean
          can_request?: boolean
          can_staff_all?: boolean
          specialties?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          can_approve?: boolean
          can_request?: boolean
          can_staff_all?: boolean
          specialties?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          allowed_sections: string[] | null
          created_at: string
          email: string | null
          employee_id: string | null
          full_name: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          allowed_sections?: string[] | null
          created_at?: string
          email?: string | null
          employee_id?: string | null
          full_name?: string | null
          id: string
        }
        Update: {
          allowed_sections?: string[] | null
          created_at?: string
          email?: string | null
          employee_id?: string | null
          full_name?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profiles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      project_ctr_quantities: {
        Row: {
          catalog_item_id: string
          changed_by: string | null
          ends_on: string
          is_override: boolean
          quantity: number
          site_id: string
          starts_on: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          catalog_item_id: string
          changed_by?: string | null
          ends_on: string
          is_override?: boolean
          quantity: number
          site_id: string
          starts_on: string
          updated_at?: string
        }
        Update: {
          catalog_item_id?: string
          changed_by?: string | null
          ends_on?: string
          is_override?: boolean
          quantity?: number
          site_id?: string
          starts_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_ctr_quantities_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "report_catalog_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_ctr_quantities_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      published_plan_shifts: {
        Row: {
          plan_id: string
          shift_id: string
        }
        ComputedFields: never
        Insert: {
          plan_id: string
          shift_id: string
        }
        Update: {
          plan_id?: string
          shift_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "published_plan_shifts_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "site_work_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "published_plan_shifts_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      punch_device_sites: {
        Row: {
          device_id: string
          site_id: string
        }
        ComputedFields: never
        Insert: {
          device_id: string
          site_id: string
        }
        Update: {
          device_id?: string
          site_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "punch_device_sites_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: true
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punch_device_sites_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      punch_notices: {
        Row: {
          created_at: string
          employee_id: string
          review_id: string
          seen: boolean
          stage: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          review_id: string
          seen?: boolean
          stage: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          review_id?: string
          seen?: boolean
          stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "punch_notices_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "punch_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      punch_review_logs: {
        Row: {
          log_id: string
          review_id: string
        }
        ComputedFields: never
        Insert: {
          log_id: string
          review_id: string
        }
        Update: {
          log_id?: string
          review_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "punch_review_logs_log_id_fkey"
            columns: ["log_id"]
            isOneToOne: true
            referencedRelation: "attendance_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punch_review_logs_log_id_fkey"
            columns: ["log_id"]
            isOneToOne: true
            referencedRelation: "reviewed_punches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punch_review_logs_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "punch_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      punch_reviews: {
        Row: {
          actor: string | null
          created_at: string
          decided_at: string | null
          employee_id: string
          ends: string | null
          first_punch: string
          id: string
          plan_id: string | null
          reason: string | null
          shift_id: string | null
          site_id: string | null
          starts: string | null
          state: string
          work_day: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          created_at?: string
          decided_at?: string | null
          employee_id: string
          ends?: string | null
          first_punch: string
          id?: string
          plan_id?: string | null
          reason?: string | null
          shift_id?: string | null
          site_id?: string | null
          starts?: string | null
          state: string
          work_day: string
        }
        Update: {
          actor?: string | null
          created_at?: string
          decided_at?: string | null
          employee_id?: string
          ends?: string | null
          first_punch?: string
          id?: string
          plan_id?: string | null
          reason?: string | null
          shift_id?: string | null
          site_id?: string | null
          starts?: string | null
          state?: string
          work_day?: string
        }
        Relationships: []
      }
      quick_chat_updates: {
        Row: {
          account: string
          changed: string
        }
        ComputedFields: never
        Insert: {
          account: string
          changed?: string
        }
        Update: {
          account?: string
          changed?: string
        }
        Relationships: [
          {
            foreignKeyName: "quick_chat_updates_account_fkey"
            columns: ["account"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      report_catalog_items: {
        Row: {
          created_at: string
          id: string
          is_archived: boolean
          kind: string
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_archived?: boolean
          kind: string
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_archived?: boolean
          kind?: string
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      salary_additions: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          description: string | null
          employee_id: string
          id: string
          kind: string
          letter_id: string | null
          month: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          employee_id: string
          id?: string
          kind?: string
          letter_id?: string | null
          month: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          employee_id?: string
          id?: string
          kind?: string
          letter_id?: string | null
          month?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "salary_additions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salary_additions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      security_clearances: {
        Row: {
          clearance_kind: string
          clearance_no: string
          created_at: string
          employee_id: string | null
          entity_type: string
          expires_at: string
          id: string
          issued_at: string
          issued_by: string | null
          machinery_id: string | null
          notes: string | null
          promoted_from_id: string | null
          revoked_at: string | null
          revoked_reason: string | null
          status: string
          updated_at: string
          vehicle_id: string | null
          verification_token: string
        }
        ComputedFields: never
        Insert: {
          clearance_kind: string
          clearance_no: string
          created_at?: string
          employee_id?: string | null
          entity_type: string
          expires_at: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          machinery_id?: string | null
          notes?: string | null
          promoted_from_id?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string | null
          verification_token?: string
        }
        Update: {
          clearance_kind?: string
          clearance_no?: string
          created_at?: string
          employee_id?: string | null
          entity_type?: string
          expires_at?: string
          id?: string
          issued_at?: string
          issued_by?: string | null
          machinery_id?: string | null
          notes?: string | null
          promoted_from_id?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          status?: string
          updated_at?: string
          vehicle_id?: string | null
          verification_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "security_clearances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "security_clearances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "security_clearances_machinery_id_fkey"
            columns: ["machinery_id"]
            isOneToOne: false
            referencedRelation: "machinery"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "security_clearances_promoted_from_id_fkey"
            columns: ["promoted_from_id"]
            isOneToOne: false
            referencedRelation: "security_clearances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "security_clearances_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      self_attendance_settings: {
        Row: {
          id: boolean
          latest_check_in_time: string | null
          latest_check_out_time: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          latest_check_in_time?: string | null
          latest_check_out_time?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          latest_check_in_time?: string | null
          latest_check_out_time?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      shifts: {
        Row: {
          created_at: string
          end_time: string
          grace_minutes: number
          id: string
          name: string
          start_time: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_time: string
          grace_minutes?: number
          id?: string
          name: string
          start_time: string
        }
        Update: {
          created_at?: string
          end_time?: string
          grace_minutes?: number
          id?: string
          name?: string
          start_time?: string
        }
        Relationships: []
      }
      shutdown_reviews: {
        Row: {
          action: string
          actor: string
          actor_name: string
          created_at: string
          devices: string[]
          employee_id: string
          employee_name: string
          employee_no: string
          extra_hours: number | null
          id: string
          previous_id: string | null
          punches: string[]
          reason: string
          shift: string
          work_day: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string
          actor_name: string
          created_at?: string
          devices: string[]
          employee_id: string
          employee_name: string
          employee_no: string
          extra_hours?: never
          id?: string
          previous_id?: string | null
          punches: string[]
          reason: string
          shift: string
          work_day: string
        }
        Update: {
          action?: string
          actor?: string
          actor_name?: string
          created_at?: string
          devices?: string[]
          employee_id?: string
          employee_name?: string
          employee_no?: string
          extra_hours?: never
          id?: string
          previous_id?: string | null
          punches?: string[]
          reason?: string
          shift?: string
          work_day?: string
        }
        Relationships: [
          {
            foreignKeyName: "shutdown_reviews_previous_id_fkey"
            columns: ["previous_id"]
            isOneToOne: false
            referencedRelation: "shutdown_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      site_ctr_budgets: {
        Row: {
          budget_iqd: number
          site_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          budget_iqd: number
          site_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          budget_iqd?: number
          site_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_ctr_budgets_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: true
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_report_lines: {
        Row: {
          catalog_item_id: string | null
          created_at: string
          id: string
          idle_count: number
          item_name: string
          kind: string
          report_id: string
          site_count: number | null
          total_count: number
          workforce_notes: string | null
          working_count: number
          workshop_count: number | null
        }
        ComputedFields: never
        Insert: {
          catalog_item_id?: string | null
          created_at?: string
          id?: string
          idle_count?: number
          item_name: string
          kind: string
          report_id: string
          site_count?: number | null
          total_count?: number
          workforce_notes?: string | null
          working_count?: number
          workshop_count?: number | null
        }
        Update: {
          catalog_item_id?: string | null
          created_at?: string
          id?: string
          idle_count?: number
          item_name?: string
          kind?: string
          report_id?: string
          site_count?: number | null
          total_count?: number
          workforce_notes?: string | null
          working_count?: number
          workshop_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_report_lines_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "report_catalog_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_daily_report_lines_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "site_daily_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      site_daily_reports: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          report_date: string
          site_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          report_date: string
          site_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          report_date?: string
          site_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_daily_reports_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      site_settings: {
        Row: {
          brand_primary_color: string
          company_name_ar: string | null
          company_name_en: string | null
          company_subtitle_ar: string | null
          company_subtitle_en: string | null
          forms_header_line_ar: string | null
          forms_header_line_en: string | null
          id: boolean
          logo_url: string | null
        }
        ComputedFields: never
        Insert: {
          brand_primary_color?: string
          company_name_ar?: string | null
          company_name_en?: string | null
          company_subtitle_ar?: string | null
          company_subtitle_en?: string | null
          forms_header_line_ar?: string | null
          forms_header_line_en?: string | null
          id?: boolean
          logo_url?: string | null
        }
        Update: {
          brand_primary_color?: string
          company_name_ar?: string | null
          company_name_en?: string | null
          company_subtitle_ar?: string | null
          company_subtitle_en?: string | null
          forms_header_line_ar?: string | null
          forms_header_line_en?: string | null
          id?: boolean
          logo_url?: string | null
        }
        Relationships: []
      }
      site_shift_observations: {
        Row: {
          id: string
          lines: NonNullable<Json>
          notes: string | null
          period: string
          plan_id: string | null
          plan_version: string | null
          report_date: string
          shift_id: string
          site_id: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          lines: NonNullable<Json>
          notes?: string | null
          period: string
          plan_id?: string | null
          plan_version?: string | null
          report_date: string
          shift_id: string
          site_id: string
          updated_at?: string
          updated_by?: string
        }
        Update: {
          id?: string
          lines?: NonNullable<Json>
          notes?: string | null
          period?: string
          plan_id?: string | null
          plan_version?: string | null
          report_date?: string
          shift_id?: string
          site_id?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_shift_observations_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_shift_observations_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      site_work_plan_decisions: {
        Row: {
          actor_id: string | null
          decided_at: string
          id: number
          next_status: string
          plan_id: string
          previous_status: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          decided_at?: string
          id?: never
          next_status: string
          plan_id: string
          previous_status: string
        }
        Update: {
          actor_id?: string | null
          decided_at?: string
          id?: never
          next_status?: string
          plan_id?: string
          previous_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_work_plan_decisions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "site_work_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      site_work_plans: {
        Row: {
          applicant_name: string | null
          assigned_staff: NonNullable<Json>
          created_at: string
          ctr_overrun_reason: string | null
          engineer_notes: string | null
          final_plan: Json | null
          id: string
          management_notes: string | null
          planning_notes: string | null
          request_date: string
          request_notes: string | null
          requested_by: string | null
          requested_by_name: string | null
          site_id: string
          site_name: string
          specialties: NonNullable<Json>
          status: string
          submission_key: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applicant_name?: string | null
          assigned_staff?: NonNullable<Json>
          created_at?: string
          ctr_overrun_reason?: string | null
          engineer_notes?: string | null
          final_plan?: Json | null
          id?: string
          management_notes?: string | null
          planning_notes?: string | null
          request_date: string
          request_notes?: string | null
          requested_by?: string | null
          requested_by_name?: string | null
          site_id: string
          site_name: string
          specialties?: NonNullable<Json>
          status?: string
          submission_key?: string | null
          updated_at?: string
        }
        Update: {
          applicant_name?: string | null
          assigned_staff?: NonNullable<Json>
          created_at?: string
          ctr_overrun_reason?: string | null
          engineer_notes?: string | null
          final_plan?: Json | null
          id?: string
          management_notes?: string | null
          planning_notes?: string | null
          request_date?: string
          request_notes?: string | null
          requested_by?: string | null
          requested_by_name?: string | null
          site_id?: string
          site_name?: string
          specialties?: NonNullable<Json>
          status?: string
          submission_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_work_plans_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      sites: {
        Row: {
          client: string | null
          created_at: string
          ctr_code: string
          description: string | null
          end_date: string | null
          geofence_radius_meters: number
          id: string
          latitude: number | null
          location: string | null
          longitude: number | null
          name: string
          site_admin_employee_id: string | null
          start_date: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client?: string | null
          created_at?: string
          ctr_code: string
          description?: string | null
          end_date?: string | null
          geofence_radius_meters?: number
          id?: string
          latitude?: number | null
          location?: string | null
          longitude?: number | null
          name: string
          site_admin_employee_id?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          client?: string | null
          created_at?: string
          ctr_code?: string
          description?: string | null
          end_date?: string | null
          geofence_radius_meters?: number
          id?: string
          latitude?: number | null
          location?: string | null
          longitude?: number | null
          name?: string
          site_admin_employee_id?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sites_site_admin_employee_id_fkey"
            columns: ["site_admin_employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sites_site_admin_employee_id_fkey"
            columns: ["site_admin_employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_dispatch_lines: {
        Row: {
          dispatch_id: string
          employee_id: string
          id: string
          official_position: string | null
          sort_order: number
          specialty_category: string
        }
        ComputedFields: never
        Insert: {
          dispatch_id: string
          employee_id: string
          id?: string
          official_position?: string | null
          sort_order: number
          specialty_category: string
        }
        Update: {
          dispatch_id?: string
          employee_id?: string
          id?: string
          official_position?: string | null
          sort_order?: number
          specialty_category?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_dispatch_lines_dispatch_id_fkey"
            columns: ["dispatch_id"]
            isOneToOne: false
            referencedRelation: "staff_dispatches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_dispatch_lines_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_dispatch_lines_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_dispatches: {
        Row: {
          created_at: string
          created_by: string
          dispatch_date: string
          id: string
          location_name: string | null
          notes: string
          site_id: string | null
          status: string
          title: string
          updated_at: string
          workshop_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          dispatch_date?: string
          id?: string
          location_name?: string | null
          notes?: string
          site_id?: string | null
          status?: string
          title: string
          updated_at?: string
          workshop_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          dispatch_date?: string
          id?: string
          location_name?: string | null
          notes?: string
          site_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          workshop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_dispatches_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_dispatches_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "daily_workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_count_lines: {
        Row: {
          count_id: string
          counted_qty: number
          id: string
          item_id: string
          system_qty: number
        }
        ComputedFields: never
        Insert: {
          count_id: string
          counted_qty?: number
          id?: string
          item_id: string
          system_qty?: number
        }
        Update: {
          count_id?: string
          counted_qty?: number
          id?: string
          item_id?: string
          system_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_count_lines_count_id_fkey"
            columns: ["count_id"]
            isOneToOne: false
            referencedRelation: "stock_counts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_count_lines_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "warehouse_items"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_counts: {
        Row: {
          count_date: string
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          status: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          count_date?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          status?: string | null
          warehouse_id: string
        }
        Update: {
          count_date?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          status?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_counts_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          count_id: string | null
          created_at: string
          created_by: string | null
          employee_id: string | null
          id: string
          item_id: string
          maintenance_record_id: string | null
          material_request_id: string | null
          material_request_item_id: string | null
          material_request_receipt_id: string | null
          movement_date: string
          movement_type: string
          notes: string | null
          qty_delta: number
          related_warehouse_id: string | null
          site_id: string | null
          unit_cost: number | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          count_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string | null
          id?: string
          item_id: string
          maintenance_record_id?: string | null
          material_request_id?: string | null
          material_request_item_id?: string | null
          material_request_receipt_id?: string | null
          movement_date?: string
          movement_type: string
          notes?: string | null
          qty_delta: number
          related_warehouse_id?: string | null
          site_id?: string | null
          unit_cost?: number | null
          warehouse_id: string
        }
        Update: {
          count_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string | null
          id?: string
          item_id?: string
          maintenance_record_id?: string | null
          material_request_id?: string | null
          material_request_item_id?: string | null
          material_request_receipt_id?: string | null
          movement_date?: string
          movement_type?: string
          notes?: string | null
          qty_delta?: number
          related_warehouse_id?: string | null
          site_id?: string | null
          unit_cost?: number | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "warehouse_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_maintenance_record_id_fkey"
            columns: ["maintenance_record_id"]
            isOneToOne: false
            referencedRelation: "maintenance_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_material_request_id_fkey"
            columns: ["material_request_id"]
            isOneToOne: false
            referencedRelation: "material_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_material_request_item_id_fkey"
            columns: ["material_request_item_id"]
            isOneToOne: false
            referencedRelation: "material_request_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_material_request_receipt_id_fkey"
            columns: ["material_request_receipt_id"]
            isOneToOne: false
            referencedRelation: "material_request_receipts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_related_warehouse_id_fkey"
            columns: ["related_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_batches: {
        Row: {
          device_id: string | null
          duplicate_count: number
          error_count: number
          error_details: NonNullable<Json>
          id: string
          inserted_count: number
          mobile_operator_id: string | null
          mobile_operator_name: string | null
          mobile_payload_hash: string | null
          mobile_pulled_at: string | null
          mobile_status: string | null
          received_at: string
          record_count: number
          unmatched_count: number
        }
        ComputedFields: never
        Insert: {
          device_id?: string | null
          duplicate_count?: number
          error_count?: number
          error_details?: NonNullable<Json>
          id?: string
          inserted_count?: number
          mobile_operator_id?: string | null
          mobile_operator_name?: string | null
          mobile_payload_hash?: string | null
          mobile_pulled_at?: string | null
          mobile_status?: string | null
          received_at?: string
          record_count?: number
          unmatched_count?: number
        }
        Update: {
          device_id?: string | null
          duplicate_count?: number
          error_count?: number
          error_details?: NonNullable<Json>
          id?: string
          inserted_count?: number
          mobile_operator_id?: string | null
          mobile_operator_name?: string | null
          mobile_payload_hash?: string | null
          mobile_pulled_at?: string | null
          mobile_status?: string | null
          received_at?: string
          record_count?: number
          unmatched_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "sync_batches_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      task_checklist_items: {
        Row: {
          completed_at: string | null
          completed_by: string | null
          created_at: string
          created_by: string
          id: string
          is_completed: boolean
          label: string
          sort_order: number
          task_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string
          id?: string
          is_completed?: boolean
          label: string
          sort_order?: number
          task_id: string
        }
        Update: {
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          created_by?: string
          id?: string
          is_completed?: boolean
          label?: string
          sort_order?: number
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_checklist_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "employee_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_checklist_items_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "task_effective_profiles"
            referencedColumns: ["task_id"]
          },
        ]
      }
      task_message_links: {
        Row: {
          author: string
          linked_at: string
          message_id: number
          room_id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          author?: string
          linked_at?: string
          message_id: number
          room_id: string
          task_id: string
        }
        Update: {
          author?: string
          linked_at?: string
          message_id?: number
          room_id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_message_links_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "employee_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_message_links_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "task_effective_profiles"
            referencedColumns: ["task_id"]
          },
        ]
      }
      team_guidance_notes: {
        Row: {
          author_id: string
          content: string
          created_at: string
          department_id: string
          id: string
          note_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          content: string
          created_at?: string
          department_id: string
          id?: string
          note_date?: string
          updated_at?: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          department_id?: string
          id?: string
          note_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_guidance_notes_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      team_guidance_recipients: {
        Row: {
          created_at: string
          employee_id: string | null
          guidance_id: string
          id: string
          read_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id?: string | null
          guidance_id: string
          id?: string
          read_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          employee_id?: string | null
          guidance_id?: string
          id?: string
          read_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "team_guidance_recipients_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_guidance_recipients_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_guidance_recipients_guidance_id_fkey"
            columns: ["guidance_id"]
            isOneToOne: false
            referencedRelation: "team_guidance_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      team_task_templates: {
        Row: {
          active: boolean
          assignee_employee_ids: string[]
          checklist_items: string[]
          closing_requirement: string
          created_at: string
          created_by: string
          department_id: string
          description: string | null
          due_offset_days: number
          end_date: string | null
          id: string
          interval_days: number | null
          month_day: number | null
          priority: string
          recurrence_rule: string
          require_review: boolean
          scheduled_time: string | null
          start_date: string
          task_type: string
          title: string
          updated_at: string
          weekdays: number[] | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          assignee_employee_ids?: string[]
          checklist_items?: string[]
          closing_requirement?: string
          created_at?: string
          created_by?: string
          department_id: string
          description?: string | null
          due_offset_days?: number
          end_date?: string | null
          id?: string
          interval_days?: number | null
          month_day?: number | null
          priority?: string
          recurrence_rule: string
          require_review?: boolean
          scheduled_time?: string | null
          start_date?: string
          task_type?: string
          title: string
          updated_at?: string
          weekdays?: number[] | null
        }
        Update: {
          active?: boolean
          assignee_employee_ids?: string[]
          checklist_items?: string[]
          closing_requirement?: string
          created_at?: string
          created_by?: string
          department_id?: string
          description?: string | null
          due_offset_days?: number
          end_date?: string | null
          id?: string
          interval_days?: number | null
          month_day?: number | null
          priority?: string
          recurrence_rule?: string
          require_review?: boolean
          scheduled_time?: string | null
          start_date?: string
          task_type?: string
          title?: string
          updated_at?: string
          weekdays?: number[] | null
        }
        Relationships: [
          {
            foreignKeyName: "team_task_templates_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      training_course_types: {
        Row: {
          code: string
          created_at: string
          default_validity_months: number
          department_id: string | null
          id: string
          is_active: boolean
          name_ar: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          default_validity_months?: number
          department_id?: string | null
          id?: string
          is_active?: boolean
          name_ar: string
        }
        Update: {
          code?: string
          created_at?: string
          default_validity_months?: number
          department_id?: string | null
          id?: string
          is_active?: boolean
          name_ar?: string
        }
        Relationships: [
          {
            foreignKeyName: "training_course_types_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      training_requests: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          course_type_id: string
          created_at: string
          employee_id: string
          id: string
          notes: string | null
          rejection_reason: string | null
          request_type: string
          requested_by: string | null
          status: string
          target_approver_id: string | null
          target_department_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          course_type_id: string
          created_at?: string
          employee_id: string
          id?: string
          notes?: string | null
          rejection_reason?: string | null
          request_type: string
          requested_by?: string | null
          status?: string
          target_approver_id?: string | null
          target_department_id?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          course_type_id?: string
          created_at?: string
          employee_id?: string
          id?: string
          notes?: string | null
          rejection_reason?: string | null
          request_type?: string
          requested_by?: string | null
          status?: string
          target_approver_id?: string | null
          target_department_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "training_requests_course_type_id_fkey"
            columns: ["course_type_id"]
            isOneToOne: false
            referencedRelation: "training_course_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_requests_target_approver_id_fkey"
            columns: ["target_approver_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_requests_target_approver_id_fkey"
            columns: ["target_approver_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "training_requests_target_department_id_fkey"
            columns: ["target_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      uploaded_files: {
        Row: {
          content_hash: string | null
          created_at: string
          device_id: string | null
          device_serial: string | null
          error_message: string | null
          file_name: string
          file_size: number | null
          id: string
          inserted_logs: number | null
          is_duplicate: boolean
          logs_count: number | null
          processed_at: string | null
          punch_time_zone: string | null
          status: Database["public"]["Enums"]["upload_status"]
          storage_path: string
          uploaded_by: string | null
          users_count: number | null
        }
        ComputedFields: never
        Insert: {
          content_hash?: string | null
          created_at?: string
          device_id?: string | null
          device_serial?: string | null
          error_message?: string | null
          file_name: string
          file_size?: number | null
          id?: string
          inserted_logs?: number | null
          is_duplicate?: boolean
          logs_count?: number | null
          processed_at?: string | null
          punch_time_zone?: string | null
          status?: Database["public"]["Enums"]["upload_status"]
          storage_path: string
          uploaded_by?: string | null
          users_count?: number | null
        }
        Update: {
          content_hash?: string | null
          created_at?: string
          device_id?: string | null
          device_serial?: string | null
          error_message?: string | null
          file_name?: string
          file_size?: number | null
          id?: string
          inserted_logs?: number | null
          is_duplicate?: boolean
          logs_count?: number | null
          processed_at?: string | null
          punch_time_zone?: string | null
          status?: Database["public"]["Enums"]["upload_status"]
          storage_path?: string
          uploaded_by?: string | null
          users_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "uploaded_files_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
      user_departments: {
        Row: {
          created_at: string
          department_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_departments_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vehicle_fuel_vouchers: {
        Row: {
          created_at: string | null
          created_by: string | null
          driver_id: string | null
          fuel_station: string | null
          fuel_type: string
          id: string
          liters: number
          notes: string | null
          odometer_reading: number | null
          price_per_liter: number
          receipt_image_url: string | null
          total_cost: number
          updated_at: string | null
          vehicle_id: string
          voucher_date: string
          voucher_no: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          driver_id?: string | null
          fuel_station?: string | null
          fuel_type: string
          id?: string
          liters: number
          notes?: string | null
          odometer_reading?: number | null
          price_per_liter?: number
          receipt_image_url?: string | null
          total_cost?: number
          updated_at?: string | null
          vehicle_id: string
          voucher_date?: string
          voucher_no: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          driver_id?: string | null
          fuel_station?: string | null
          fuel_type?: string
          id?: string
          liters?: number
          notes?: string | null
          odometer_reading?: number | null
          price_per_liter?: number
          receipt_image_url?: string | null
          total_cost?: number
          updated_at?: string | null
          vehicle_id?: string
          voucher_date?: string
          voucher_no?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_fuel_vouchers_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_fuel_vouchers_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_fuel_vouchers_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_maintenance_schedules: {
        Row: {
          created_at: string
          id: string
          interval_km: number
          last_service_odometer: number
          next_due_odometer: number
          service_type: string
          updated_at: string
          vehicle_id: string
          warning_threshold_km: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          interval_km?: number
          last_service_odometer?: number
          next_due_odometer: number
          service_type: string
          updated_at?: string
          vehicle_id: string
          warning_threshold_km?: number
        }
        Update: {
          created_at?: string
          id?: string
          interval_km?: number
          last_service_odometer?: number
          next_due_odometer?: number
          service_type?: string
          updated_at?: string
          vehicle_id?: string
          warning_threshold_km?: number
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_maintenance_schedules_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_monthly_operations: {
        Row: {
          created_at: string
          id: string
          month: string
          notes: string | null
          operating_dates: string[]
          operating_days: number
          updated_at: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          month: string
          notes?: string | null
          operating_dates?: string[]
          operating_days?: number
          updated_at?: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          id?: string
          month?: string
          notes?: string | null
          operating_dates?: string[]
          operating_days?: number
          updated_at?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_monthly_operations_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_movements: {
        Row: {
          arrived_at: string | null
          direction: string
          id: number
          location_name: string
          request_id: string
          scanned_at: string
          scanned_by: string
          scanner_name: string
          site_id: string | null
          vehicle_id: string
          vehicle_name: string
          vehicle_no: string
          workshop_id: string | null
        }
        ComputedFields: never
        Insert: {
          arrived_at?: string | null
          direction: string
          id?: never
          location_name: string
          request_id: string
          scanned_at?: string
          scanned_by: string
          scanner_name: string
          site_id?: string | null
          vehicle_id: string
          vehicle_name: string
          vehicle_no: string
          workshop_id?: string | null
        }
        Update: {
          arrived_at?: string | null
          direction?: string
          id?: never
          location_name?: string
          request_id?: string
          scanned_at?: string
          scanned_by?: string
          scanner_name?: string
          site_id?: string | null
          vehicle_id?: string
          vehicle_name?: string
          vehicle_no?: string
          workshop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_movements_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_movements_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_movements_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "daily_workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_passenger_assignments: {
        Row: {
          created_at: string
          employee_id: string
          ends_on: string | null
          id: string
          starts_on: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          ends_on?: string | null
          id?: string
          starts_on: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          ends_on?: string | null
          id?: string
          starts_on?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_passenger_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_passenger_assignments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_passenger_assignments_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_tracking_codes: {
        Row: {
          token: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          token?: string
          vehicle_id: string
        }
        Update: {
          token?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_tracking_codes_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: true
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_tracking_posts: {
        Row: {
          site_id: string | null
          user_id: string
          workshop_id: string | null
        }
        ComputedFields: never
        Insert: {
          site_id?: string | null
          user_id: string
          workshop_id?: string | null
        }
        Update: {
          site_id?: string | null
          user_id?: string
          workshop_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_tracking_posts_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_tracking_posts_workshop_id_fkey"
            columns: ["workshop_id"]
            isOneToOne: false
            referencedRelation: "daily_workshops"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicles: {
        Row: {
          created_at: string
          currency: string
          current_driver_id: string | null
          current_odometer: number
          daily_rate: number
          fuel_type: string
          id: string
          is_active: boolean
          last_fuel_date: string | null
          name: string
          notes: string | null
          passenger_capacity: number | null
          security_permit_expiry: string | null
          updated_at: string
          vehicle_class: string
          vehicle_image_url: string | null
          vehicle_no: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          current_driver_id?: string | null
          current_odometer?: number
          daily_rate?: number
          fuel_type?: string
          id?: string
          is_active?: boolean
          last_fuel_date?: string | null
          name: string
          notes?: string | null
          passenger_capacity?: number | null
          security_permit_expiry?: string | null
          updated_at?: string
          vehicle_class: string
          vehicle_image_url?: string | null
          vehicle_no: string
        }
        Update: {
          created_at?: string
          currency?: string
          current_driver_id?: string | null
          current_odometer?: number
          daily_rate?: number
          fuel_type?: string
          id?: string
          is_active?: boolean
          last_fuel_date?: string | null
          name?: string
          notes?: string | null
          passenger_capacity?: number | null
          security_permit_expiry?: string | null
          updated_at?: string
          vehicle_class?: string
          vehicle_image_url?: string | null
          vehicle_no?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_current_driver_id_fkey"
            columns: ["current_driver_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_current_driver_id_fkey"
            columns: ["current_driver_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      violation_reports: {
        Row: {
          anonymous: boolean
          created_at: string
          created_by: string
          department_id: string
          details: string
          id: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          anonymous?: boolean
          created_at?: string
          created_by?: string
          department_id: string
          details: string
          id?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          anonymous?: boolean
          created_at?: string
          created_by?: string
          department_id?: string
          details?: string
          id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "violation_reports_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      wage_approval_versions: {
        Row: {
          actor: string
          approved_at: string
          approved_data: NonNullable<Json>
          effective_date: string
          id: number
          previous_data: Json | null
          rate_id: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          approved_at?: string
          approved_data: NonNullable<Json>
          effective_date: string
          id?: never
          previous_data?: Json | null
          rate_id: string
        }
        Update: {
          actor?: string
          approved_at?: string
          approved_data?: NonNullable<Json>
          effective_date?: string
          id?: never
          previous_data?: Json | null
          rate_id?: string
        }
        Relationships: []
      }
      wage_rates: {
        Row: {
          created_at: string
          currency: string
          daily_rate: number
          id: string
          monthly_rate: number
          notes: string | null
          overtime_hour_rate: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          daily_rate?: number
          id?: string
          monthly_rate?: number
          notes?: string | null
          overtime_hour_rate?: number
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          daily_rate?: number
          id?: string
          monthly_rate?: number
          notes?: string | null
          overtime_hour_rate?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      warehouse_items: {
        Row: {
          code: string | null
          created_at: string
          id: string
          is_active: boolean
          kind: string
          min_qty: number
          name: string
          unit: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          min_qty?: number
          name: string
          unit?: string
          unit_cost?: number
        }
        Update: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          kind?: string
          min_qty?: number
          name?: string
          unit?: string
          unit_cost?: number
        }
        Relationships: []
      }
      warehouses: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          is_main: boolean
          is_maintenance: boolean
          name: string
          notes: string | null
          site_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_main?: boolean
          is_maintenance?: boolean
          name: string
          notes?: string | null
          site_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          is_main?: boolean
          is_maintenance?: boolean
          name?: string
          notes?: string | null
          site_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_site_id_fkey"
            columns: ["site_id"]
            isOneToOne: false
            referencedRelation: "sites"
            referencedColumns: ["id"]
          },
        ]
      }
      zkteco_sync_keys: {
        Row: {
          created_at: string
          created_by: string | null
          device_id: string
          id: string
          key_hash: string
          key_prefix: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          device_id: string
          id?: string
          key_hash: string
          key_prefix: string
          revoked_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          device_id?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "zkteco_sync_keys_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      certificate_register: {
        Row: {
          attachment_url: string | null
          certificate_no: string | null
          course_type: string | null
          course_type_id: string | null
          days_remaining: number | null
          department: string | null
          employee_id: string | null
          employee_name: string | null
          employee_no: string | null
          expiry_date: string | null
          id: string | null
          issue_date: string | null
          renewed_from_id: string | null
          specialty: string | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "employee_certifications_course_type_id_fkey"
            columns: ["course_type_id"]
            isOneToOne: false
            referencedRelation: "training_course_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_certifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_certifications_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_certifications_renewed_from_id_fkey"
            columns: ["renewed_from_id"]
            isOneToOne: false
            referencedRelation: "certificate_register"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_certifications_renewed_from_id_fkey"
            columns: ["renewed_from_id"]
            isOneToOne: false
            referencedRelation: "employee_certifications"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_travel_register: {
        Row: {
          cancelled: boolean | null
          created_at: string | null
          created_by: string | null
          deadline: string | null
          destination: string | null
          employee_id: string | null
          employee_no: string | null
          ends: string | null
          full_name: string | null
          id: string | null
          kind: string | null
          nationality: string | null
          notes: string | null
          origin: string | null
          passport_expiry: string | null
          reference: string | null
          residency_expiry: string | null
          revision: number | null
          starts: string | null
          state: string | null
          updated_at: string | null
          updated_by: string | null
          visa_expiry: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      personnel_books: {
        Row: {
          category: string | null
          employee_no: string | null
          full_name: string | null
          id: string | null
          issued: string | null
          notes: string | null
          number: string | null
          position: string | null
          ref: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      personnel_expiries: {
        Row: {
          department_name: string | null
          employee_no: string | null
          expires: string | null
          full_name: string | null
          id: string | null
          item: string | null
          remaining: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      personnel_register: {
        Row: {
          address: string | null
          appointment_decision: string | null
          appointment_decision_date: string | null
          approval: string | null
          attendance_device_id: string | null
          basic_safety_course: string | null
          birth_date: string | null
          blacklist: string | null
          blacklist_notes: string | null
          clearance_date: string | null
          course_date: string | null
          course_done: string | null
          course_nomination_date: string | null
          course_nomination_form: string | null
          created_at: string | null
          ctr_code: string | null
          cv_copy: string | null
          data_entry_by: string | null
          degrees: string | null
          department_id: string | null
          department_name: string | null
          digital: boolean | null
          division: string | null
          driving_license: string | null
          email_submission_date: string | null
          emailed: string | null
          employee_contract_nomination: string | null
          employee_no: string | null
          employment_form: string | null
          erp_no: string | null
          executive_guidance_follow_up: string | null
          executive_guidance_notes: string | null
          extra_positions: string | null
          files: string | null
          full_name: string | null
          graduation_certificate: string | null
          hire_date: string | null
          id: string | null
          id_no: string | null
          identity_or_passport_number: string | null
          identity_residence_copy: string | null
          last_check: string | null
          last_evaluation_date: string | null
          last_evaluation_score: string | null
          last_review_date: string | null
          last_review_notes: string | null
          last_working_day: string | null
          marital_status: string | null
          marriage_docs: string | null
          nationality: string | null
          nationality_number: string | null
          nomination_field: string | null
          notes: string | null
          notes_2: string | null
          paper: boolean | null
          paper_count: number | null
          paper_electronic_photos: string | null
          passport_copy: string | null
          passport_name: string | null
          phone1: string | null
          phone2: string | null
          policies_undertaking: string | null
          position: string | null
          progression: string | null
          project: string | null
          request1: string | null
          request2: string | null
          request3: string | null
          response: string | null
          roo: string | null
          rumaila_courses: string | null
          safety_passport_copy: string | null
          safety_passport_expiry: string | null
          safety_passport_no: string | null
          safety_passport_status: string | null
          salary_structure: string | null
          salary_type: string | null
          social_security_addition_nomination: string | null
          social_security_contract_number: string | null
          status: string | null
          supervisor_group: string | null
          tenure: string | null
          timesheet: string | null
          updated_at: string | null
          upload_notes: string | null
          visa_copy: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "employees_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      reviewed_punches: {
        Row: {
          device_id: string | null
          employee_id: string | null
          employee_no: string | null
          id: string | null
          is_suspicious: boolean | null
          review_state: string | null
          self_event_type: string | null
          source: string | null
          status: number | null
          verify_time: string | null
          work_day: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "attendance_logs_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_logs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_logs_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "personnel_register"
            referencedColumns: ["id"]
          },
        ]
      }
      task_effective_profiles: {
        Row: {
          effective: string | null
          position: string | null
          task_id: string | null
          version: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      add_erp_quality_wage: {
        Args: {
          p_daily: number
          p_effective: string
          p_monthly: number
          p_reason: string
          p_specialty: string
        }
        Returns: undefined
      }
      apply_employee_inactivity_rule: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      approve_self_attendance_early_exit: {
        Args: { p_form_id: string }
        Returns: undefined
      }
      approve_site_report_from_biometrics: {
        Args: { p_plan_id: string; p_report_date: string }
        Returns: string
      }
      approve_wage_rate: {
        Args: { p_day: string; p_id: string; p_values: Json; p_version: string }
        Returns: string
      }
      approved_project_labor: { Args: { p_day: string }; Returns: Json }
      archive_device_verification_records: {
        Args: {
          p_device: string
          p_external: number
          p_from: string
          p_processing: string
          p_search: string
          p_status: number
          p_until: string
          p_verify_type: number
        }
        Returns: number
      }
      archive_filtered_verification_records: {
        Args: { f: Json }
        Returns: number
      }
      assign_unmatched_device_pin: {
        Args: {
          p_employee_id: string
          p_previous_pin: string
          p_record_id: string
        }
        Returns: number
      }
      audit_fuel_voucher_anomalies: {
        Args: { p_voucher_id: string }
        Returns: number
      }
      award_badge_incentive: { Args: { p_badge_id: string }; Returns: string }
      can_access_department: {
        Args: { _department_id: string; _user_id: string }
        Returns: boolean
      }
      can_access_employee_goal: { Args: { _goal_id: string }; Returns: boolean }
      can_access_employee_penalty: {
        Args: { _employee_id: string }
        Returns: boolean
      }
      can_access_work_task: { Args: { _task_id: string }; Returns: boolean }
      can_approve_plans_by_grant: {
        Args: { _user_id?: string }
        Returns: boolean
      }
      can_approve_site_work_plans: {
        Args: { _user_id: string }
        Returns: boolean
      }
      can_link_task_message: {
        Args: { p_message: number; p_room: string }
        Returns: boolean
      }
      can_manage_employee_documents: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_manage_employee_goal: { Args: { _goal_id: string }; Returns: boolean }
      can_manage_erp_quality: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_manage_stock: { Args: { _uid: string }; Returns: boolean }
      can_manage_work_task: { Args: { _task_id: string }; Returns: boolean }
      can_operate_site_work_plans: {
        Args: { _user_id: string }
        Returns: boolean
      }
      can_read_self_attendance_employee: {
        Args: { p_employee_id: string }
        Returns: boolean
      }
      can_review_inventory_roster: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_staff_site_work_plans: {
        Args: { _user_id?: string }
        Returns: boolean
      }
      can_submit_employee_form: {
        Args: { p_employee: string; p_kind: string }
        Returns: boolean
      }
      can_use_staff_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      certificate_register_page: {
        Args: {
          p_department: string
          p_page: number
          p_specialty: string
          p_state: string
          p_term: string
        }
        Returns: Json
      }
      close_employee_advance: {
        Args: { p_action: string; p_advance_id: string; p_reason: string }
        Returns: undefined
      }
      commit_public_form: {
        Args: {
          p_data: Json
          p_hash: string
          p_request: string
          p_token: string
          p_version: number
        }
        Returns: string
      }
      complete_training_request: {
        Args: {
          p_attachment: string
          p_expiry: string
          p_issue: string
          p_number: string
          p_renewal: string
          p_request: string
        }
        Returns: undefined
      }
      configure_movement_archive: {
        Args: { _enabled: boolean; _retention_days: number }
        Returns: undefined
      }
      create_chat_task: {
        Args: { p_message: number; p_room: string; p_task: Json }
        Returns: string
      }
      create_employee_goal_task: {
        Args: {
          _description?: string
          _due_date?: string
          _goal_id: string
          _priority?: string
          _title: string
        }
        Returns: string
      }
      create_work_task_assignments: {
        Args: {
          _checklist_items: string[]
          _closing_requirement: string
          _department_id: string
          _description: string
          _due_date: string
          _employee_ids: string[]
          _manager_note: string
          _priority: string
          _require_review: boolean
          _task_date: string
          _title: string
        }
        Returns: number
      }
      current_employee_id: { Args: Record<PropertyKey, never>; Returns: string }
      current_work_plan_permissions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      daily_inventory_access: { Args: { p_cost: boolean }; Returns: boolean }
      daily_inventory_board: {
        Args: {
          p_cost?: boolean
          p_day: string
          p_location?: string
          p_page?: number
          p_project?: string
          p_state?: string
        }
        Returns: Json
      }
      daily_inventory_detail: {
        Args: { p_cost?: boolean; p_day: string; p_site: string }
        Returns: Json
      }
      daily_inventory_materials: {
        Args: { p_day: string; p_site: string }
        Returns: {
          issued: number
          item_id: string
          item_name: string
          returned: number
          unit: string
        }[]
      }
      daily_inventory_source: {
        Args: { p_day: string; p_site: string }
        Returns: {
          actual_qty: number
          cost: number
          ctr_code: string
          location: string
          report_id: string
          report_version: string
          requires_reason: boolean
          review_token: string
          site_id: string
          site_name: string
          snapshot: Json
          source_version: string
          state: string
          uploaded_at: string
        }[]
      }
      decide_daily_inventory: {
        Args: {
          p_day: string
          p_outcome: string
          p_reason?: string
          p_site: string
          p_token: string
        }
        Returns: number
      }
      decide_employee_form: {
        Args: {
          p_action: string
          p_id: string
          p_note?: string
          p_stage: string
          p_updated: string
        }
        Returns: string
      }
      decide_hiring_request: {
        Args: { p_id: string; p_status: string }
        Returns: undefined
      }
      decide_plan_punch: {
        Args: { p_approve: boolean; p_id: string; p_reason: string }
        Returns: undefined
      }
      decide_rostered_inventory: {
        Args: {
          p_day: string
          p_outcome: string
          p_people: Json
          p_reason: string
          p_site: string
          p_token: string
        }
        Returns: number
      }
      delete_payroll_slips: { Args: { p_revision: string }; Returns: undefined }
      employee_user_id: { Args: { _employee_id: string }; Returns: string }
      erp_finance_access: { Args: Record<PropertyKey, never>; Returns: boolean }
      erp_own_employee_id: { Args: Record<PropertyKey, never>; Returns: string }
      execute_absence_penalty: {
        Args: { _penalty_id: string }
        Returns: undefined
      }
      filtered_verification_records: {
        Args: { f: Json }
        Returns: {
          archived_at: string | null
          archived_by: string | null
          attendance_log_id: string | null
          created_at: string
          device_id: string | null
          employee_id: string | null
          employee_no: string | null
          error_message: string | null
          external_log_id: number | null
          id: string
          processing_status: string
          status: number | null
          sync_batch_id: string
          upload_id: string | null
          upload_row_index: number | null
          user_pin: string
          verify_time: string
          verify_type: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "device_sync_records"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      fix_erp_quality_employee: {
        Args: {
          p_effective: string
          p_employee: string
          p_expected_position: string
          p_specialty: string
        }
        Returns: undefined
      }
      generate_employee_goal_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      generate_recurring_tasks: {
        Args: { _from: string; _to: string }
        Returns: number
      }
      get_current_employee_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_employee_custody: {
        Args: { emp_id: string }
        Returns: {
          item_code: string
          item_id: string
          item_name: string
          movement_id: string
          received_date: string
          remaining_qty: number
          unit: string
          warehouse_id: string
          warehouse_name: string
        }[]
      }
      get_employee_id_for_user: { Args: { _user_id: string }; Returns: string }
      get_executive_daily_brief: { Args: { p_date?: string }; Returns: Json }
      get_hiring_request: { Args: { p_id: string }; Returns: Json }
      get_public_form: { Args: { token: string }; Returns: Json }
      has_form_role: {
        Args: {
          _role: Database["public"]["Enums"]["form_role"]
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hse_can_manage_department: {
        Args: { _department_id: string; _user_id: string }
        Returns: boolean
      }
      hse_can_manage_report_template: {
        Args: { _department_id: string; _user_id: string }
        Returns: boolean
      }
      hse_can_review_report: {
        Args: { _employee_id: string; _user_id: string }
        Returns: boolean
      }
      hse_can_submit_kind: {
        Args: { _kind: string; _user_id: string }
        Returns: boolean
      }
      hse_is_manager: { Args: { _user_id: string }; Returns: boolean }
      hse_is_staff: { Args: { _user_id: string }; Returns: boolean }
      in_payroll_recalculation: { Args: { p_run: string }; Returns: boolean }
      ingest_mobile_device_sync: {
        Args: {
          p_batch_id: string
          p_device_id: string
          p_key_hash: string
          p_logs: Json
          p_payload_hash: string
          p_pulled_at: string
          p_serial: string
        }
        Returns: Json
      }
      ingest_uploaded_attendance_chunk: {
        Args: { p_logs: Json; p_offset: number; p_upload_id: string }
        Returns: Json
      }
      ingest_zkteco_sync: {
        Args: { p_device_id: string; p_logs: Json; p_site_id: string }
        Returns: {
          inserted_count: number
          unmatched_count: number
        }[]
      }
      inventory_candidate_numbers: {
        Args: { p_day: string; p_site: string }
        Returns: Json
      }
      inventory_cost_context: {
        Args: { p_day: string; p_site: string }
        Returns: Json
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_erp_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_maintenance_staff: { Args: { _user_id: string }; Returns: boolean }
      is_own_advance: { Args: { _advance_id: string }; Returns: boolean }
      is_planning_department_member: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      issue_employee_clearance: {
        Args: { _employee_id: string; _notes?: string }
        Returns: string
      }
      leave_balance_summary: {
        Args: { _year: number }
        Returns: {
          adjustment_days: number
          allowance_days: number
          available_days: number
          carryover_days: number
          department_id: string
          department_name: string
          employee_id: string
          employee_no: string
          full_name: string
          is_paid: boolean
          leave_type_code: string
          leave_type_id: string
          leave_type_name: string
          reserved_days: number
          used_days: number
        }[]
      }
      leave_calendar_month: {
        Args: { _month: number; _year: number }
        Returns: {
          department_name: string
          employee_id: string
          employee_no: string
          form_id: string
          form_no: number
          full_name: string
          is_paid: boolean
          leave_type_id: string
          leave_type_name: string
          status: Database["public"]["Enums"]["form_status"]
          work_date: string
        }[]
      }
      leave_work_dates: {
        Args: {
          _count_non_working_days?: boolean
          _employee_id: string
          _end_date: string
          _start_date: string
        }
        Returns: {
          work_date: string
        }[]
      }
      letter_routing: { Args: { p: Json }; Returns: Json }
      list_employee_documents: {
        Args: {
          p_document_type: string
          p_employee_id: string
          p_from: string
          p_page: number
          p_search: string
          p_to: string
        }
        Returns: Json
      }
      list_hiring_requests: { Args: { p_offset?: number }; Returns: Json }
      list_unassigned_workshop_punches: {
        Args: {
          p_date: string
          p_device_ids?: string[]
          p_excluded_employee_ids?: string[]
          p_page?: number
        }
        Returns: Json
      }
      material_delivery_lines: {
        Args: { p_request: string }
        Returns: {
          can_confirm: boolean
          can_send: boolean
          central: number
          delivered: number
          label: string
          source_id: string
          transit: number
          unit: string
        }[]
      }
      material_request_actor_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      material_request_add_purchase_batch: {
        Args: {
          _document_number: string
          _items: Json
          _notes: string
          _purchase_date: string
          _request_id: string
          _supplier: string
        }
        Returns: Json
      }
      material_request_can_read: {
        Args: { _request_id: string }
        Returns: boolean
      }
      material_request_can_request: {
        Args: { _department_id: string; _user_id: string }
        Returns: boolean
      }
      material_request_cancel: { Args: { _request_id: string }; Returns: Json }
      material_request_close: {
        Args: { _reason: string; _request_id: string }
        Returns: Json
      }
      material_request_create: {
        Args: {
          _department_id: string
          _items: Json
          _need_by_date: string
          _reason: string
          _request_type: string
          _site_id: string
          _submit: boolean
        }
        Returns: Json
      }
      material_request_edit: {
        Args: {
          _items: Json
          _need_by_date: string
          _reason: string
          _request_id: string
          _site_id: string
          _submit: boolean
        }
        Returns: Json
      }
      material_request_is_company_manager: {
        Args: { _user_id: string }
        Returns: boolean
      }
      material_request_list: {
        Args: { _request_type?: string; _search?: string; _status?: string }
        Returns: Json
      }
      material_request_options: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      material_request_planning_review: {
        Args: {
          _action: string
          _items: Json
          _note: string
          _request_id: string
        }
        Returns: Json
      }
      material_request_receive_batch: {
        Args: {
          _batch_id: string
          _idempotency_key: string
          _items: Json
          _notes: string
          _warehouse_id: string
        }
        Returns: Json
      }
      material_request_reopen: {
        Args: { _reason: string; _request_id: string }
        Returns: Json
      }
      material_request_send_purchase_batch: {
        Args: { _batch_id: string }
        Returns: Json
      }
      material_request_warehouse_review: {
        Args: { _items: Json; _request_id: string }
        Returns: Json
      }
      monthly_employee_report_identity: {
        Args: { p_employee: string }
        Returns: Json
      }
      movement_archive_admin_check: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      movement_archive_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      my_vehicle_post: { Args: Record<PropertyKey, never>; Returns: string }
      normalize_ar_name: { Args: { _s: string }; Returns: string }
      normalize_payroll_specialty: {
        Args: { p_title: string }
        Returns: string
      }
      official_letters: { Args: { p: Json }; Returns: Json }
      pay_payroll_with_advances: {
        Args: { p_method: string; p_reference?: string; p_run: string }
        Returns: undefined
      }
      payroll_employee_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          bank_account: string
          bank_name: string
          base_salary: number
          contract_type: string
          departments: Json
          employee_no: string
          full_name: string
          iban: string
          id: string
          pay_type: string
          position: string
          salary_type: string
          shifts: Json
          sites: Json
          wage_rates: Json
        }[]
      }
      payroll_read_days: {
        Args: { p_end: string; p_start: string }
        Returns: {
          employee_id: string
          notes: string
          overtime_hours: number
          status: Database["public"]["Enums"]["day_status"]
          work_date: string
        }[]
      }
      payroll_read_leave_types: {
        Args: Record<PropertyKey, never>
        Returns: {
          count_non_working_days: boolean
          id: string
          is_paid: boolean
        }[]
      }
      payroll_read_logs: {
        Args: { p_end: string; p_start: string }
        Returns: {
          employee_no: string
          id: string
          self_event_type: string
          source: string
          status: number
          verify_time: string
        }[]
      }
      payroll_read_machinery: {
        Args: Record<PropertyKey, never>
        Returns: {
          asset_number: string
          category: string
          code: string
          daily_rent: number
          id: string
          name: string
          status: string
        }[]
      }
      payroll_read_machinery_ops: {
        Args: { p_start: string }
        Returns: {
          machinery_id: string
          month: string
          operating_dates: string[]
          operating_days: number
        }[]
      }
      payroll_read_overtime: {
        Args: { p_end: string; p_start: string }
        Returns: {
          employee_id: string
          overtime_hours: number
          work_date: string
        }[]
      }
      payroll_read_schedules: {
        Args: { p_end: string; p_start: string }
        Returns: {
          effective_from: string
          effective_until: string
          employee_id: string
          end_time: string
          grace_minutes: number
          start_time: string
          weekday: number
        }[]
      }
      payroll_read_vehicle_ops: {
        Args: { p_start: string }
        Returns: {
          month: string
          operating_days: number
          vehicle_id: string
        }[]
      }
      payroll_read_vehicles: {
        Args: Record<PropertyKey, never>
        Returns: {
          currency: string
          daily_rate: number
          id: string
          is_active: boolean
          name: string
          vehicle_class: string
          vehicle_no: string
        }[]
      }
      personal_punch_month: {
        Args: { p_employee: string; p_month: string }
        Returns: Json
      }
      personnel_register_allowed: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      personnel_week: { Args: { p_begin: string }; Returns: Json }
      post_stock_count: {
        Args: { _lines: Json; _notes: string; _warehouse_id: string }
        Returns: string
      }
      preview_account_inactivity: {
        Args: { p_offset?: number }
        Returns: {
          email: string
          id: string
          last_sign_in_at: string
          starts_at: string
        }[]
      }
      process_movement_archive_batch: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      project_verified_execution: {
        Args: { p_date: string }
        Returns: {
          assignment_source: string
          conflicting: boolean
          employee_id: string
          employee_no: string
          first_punch: string
          full_name: string
          site_id: string
          specialty: string
        }[]
      }
      punch_reviewer: { Args: Record<PropertyKey, never>; Returns: boolean }
      quick_chat_api: { Args: { action: string; args?: Json }; Returns: Json }
      quick_chat_file: {
        Args: { object_name: string; writing: boolean }
        Returns: boolean
      }
      read_account_access: { Args: { p_user_id: string }; Returns: Json }
      read_account_directory: {
        Args: { p_page?: number; p_role?: string; p_search?: string }
        Returns: Json
      }
      read_approved_project_financials: {
        Args: { p_end: string; p_site_id: string; p_start: string }
        Returns: Json
      }
      read_employee_certificate_changes: {
        Args: { p_id: string }
        Returns: {
          changed_at: string
          previous: Json
        }[]
      }
      read_erp_quality: {
        Args: { p_kind: string; p_offset?: number }
        Returns: Json
      }
      read_erp_quality_specialty_employees: {
        Args: { p_offset?: number; p_specialty: string }
        Returns: {
          employee_no: string
          full_name: string
          id: string
        }[]
      }
      read_latest_payroll_slips: {
        Args: { p_page: number; p_search: string }
        Returns: Json
      }
      read_project_ctr_comparison: {
        Args: { p_date: string; p_site: string }
        Returns: {
          active_specialty: boolean
          actual_qty: number
          ctr_qty: number
          engineer_qty: number
          has_report: boolean
          has_request: boolean
          specialty: string
          specialty_id: string
        }[]
      }
      read_project_financials: {
        Args: { p_end: string; p_site_id: string; p_start: string }
        Returns: Json
      }
      read_project_material_issues: {
        Args: {
          p_end: string
          p_limit?: number
          p_offset?: number
          p_site_id: string
          p_start: string
        }
        Returns: Json
      }
      read_site_request_ctr_limits: {
        Args: { p_date: string; p_site: string }
        Returns: {
          quantity: number
          specialty: string
        }[]
      }
      read_staff_dispatch: {
        Args: { p_date: string; p_id?: string; p_offset?: number }
        Returns: Json
      }
      recalculate_payroll_from_specialties: {
        Args: { p_lines: Json; p_run: string }
        Returns: undefined
      }
      record_daily_excess_staff_deductions: {
        Args: { _accountable_employee_id: string; _report_line_ids: string[] }
        Returns: number
      }
      record_material_delivery: {
        Args: {
          p_expected: number
          p_qty: number
          p_request: string
          p_send: boolean
          p_source: string
          p_token: string
        }
        Returns: undefined
      }
      record_mobile_self_attendance: {
        Args: {
          p_accuracy_meters?: number
          p_client_event_id?: string
          p_client_recorded_at?: string
          p_device_info?: Json
          p_event_type: string
          p_face_score?: number
          p_latitude: number
          p_liveness_verified?: boolean
          p_longitude: number
          p_selfie_path?: string
          p_submitted_offline?: boolean
        }
        Returns: {
          distance_meters: number
          employee_id: string
          event_type: string
          id: string
          recorded_at: string
          site_name: string
        }[]
      }
      refresh_attendance_day_overtime: {
        Args: { p_employee_id: string; p_work_date: string }
        Returns: undefined
      }
      reorder_daily_workshops: { Args: { p_ids: string[] }; Returns: undefined }
      replace_maintenance_record_parts: {
        Args: { _parts: Json; _record_id: string }
        Returns: undefined
      }
      return_employee_custody: {
        Args: {
          _employee_id: string
          _item_id: string
          _notes?: string
          _quantity: number
          _warehouse_id: string
        }
        Returns: string
      }
      reviewed_payroll_logs: {
        Args: { p_end: string; p_start: string }
        Returns: {
          device_id: string | null
          employee_id: string | null
          employee_no: string | null
          id: string | null
          is_suspicious: boolean | null
          review_state: string | null
          self_event_type: string | null
          source: string | null
          status: number | null
          verify_time: string | null
          work_day: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "reviewed_punches"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      revise_employee_form: {
        Args: { p_changes: Json; p_id: string; p_updated: string }
        Returns: undefined
      }
      run_biometric_vs_inventory_audit: {
        Args: { p_date?: string }
        Returns: number
      }
      run_movement_archive: { Args: Record<PropertyKey, never>; Returns: Json }
      run_pre_payroll_audit: { Args: { p_month: string }; Returns: Json }
      save_account_access: {
        Args: {
          p_can_approve: boolean
          p_can_request: boolean
          p_can_staff_all: boolean
          p_departments: string[]
          p_expected?: Json
          p_full_name: string
          p_roles: Database["public"]["Enums"]["app_role"][]
          p_sections: string[]
          p_specialties: string[]
          p_user_id: string
        }
        Returns: undefined
      }
      save_ctr_day_quantities: {
        Args: { p_changes: Json; p_day: string; p_site: string }
        Returns: number
      }
      save_employee_certificate: {
        Args: {
          p_attachment: string
          p_course: string
          p_employee: string
          p_expected: string
          p_expiry: string
          p_id: string
          p_issue: string
          p_mode: string
          p_number: string
        }
        Returns: string
      }
      save_hiring_request: {
        Args: {
          p_certificates: string[]
          p_details: string
          p_has_passport: boolean
          p_id: string
          p_job_title: string
          p_name: string
          p_phone: string
        }
        Returns: string
      }
      save_maintenance_bundle: {
        Args: {
          p_files: Json
          p_header: Json
          p_id: string
          p_parts: Json
          p_version: string
        }
        Returns: string
      }
      save_payroll_draft: {
        Args: {
          p_lines: Json
          p_month: string
          p_review: boolean
          p_run: string
          p_version: string
        }
        Returns: string
      }
      save_payroll_slips: {
        Args: { p_month: string; p_rows: Json }
        Returns: undefined
      }
      save_project_ctr_quantity: {
        Args: {
          p_end: string
          p_override: boolean
          p_quantity: number
          p_site: string
          p_specialty: string
          p_start: string
        }
        Returns: undefined
      }
      save_site_daily_inventory: {
        Args: {
          p_date: string
          p_expected_updated_at: string
          p_lines: Json
          p_notes: string
          p_site: string
        }
        Returns: string
      }
      save_staff_dispatch: {
        Args: {
          p_date: string
          p_employees: string[]
          p_expected_updated_at: string
          p_id: string
          p_location: string
          p_notes: string
          p_site: string
          p_status: string
          p_title: string
          p_workshop: string
        }
        Returns: Json
      }
      scan_vehicle: {
        Args: { p_direction: string; p_request: string; p_token: string }
        Returns: {
          arrived_at: string | null
          direction: string
          id: number
          location_name: string
          request_id: string
          scanned_at: string
          scanned_by: string
          scanner_name: string
          site_id: string | null
          vehicle_id: string
          vehicle_name: string
          vehicle_no: string
          workshop_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "vehicle_movements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      scheduled_movement_archive: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      search_inventory_workshops: {
        Args: { p_date: string; p_offset?: number; p_term: string }
        Returns: {
          detail: string
          employee_id: string
          match_kind: string
          workshop_id: string
          workshop_name: string
        }[]
      }
      search_staff_dispatch: {
        Args: {
          p_category?: string
          p_mode: string
          p_offset?: number
          p_term?: string
        }
        Returns: Json
      }
      send_work_guidance: {
        Args: {
          _content: string
          _create_task: boolean
          _department_id: string
          _employee_ids: string[]
          _guidance_date: string
          _task_due_date: string
          _task_priority: string
          _title: string
        }
        Returns: {
          guidances_sent: number
          tasks_created: number
          unlinked_employees: number
        }[]
      }
      set_department_manager: {
        Args: { _department_id: string; _employee_id?: string }
        Returns: string
      }
      set_employee_profile_workshop: {
        Args: { p_employee: string; p_role: string; p_workshop: string }
        Returns: undefined
      }
      set_employee_self_attendance_check_in_grace: {
        Args: { p_employee_id: string; p_hours: number }
        Returns: undefined
      }
      set_employee_self_attendance_site_access: {
        Args: {
          p_allow_all_sites: boolean
          p_employee_id: string
          p_site_ids?: string[]
        }
        Returns: undefined
      }
      set_planning_department: {
        Args: { p_department: string }
        Returns: undefined
      }
      set_site_ctr_budget: {
        Args: { p_budget: number; p_site_id: string }
        Returns: undefined
      }
      set_workshop_daily_tasks: {
        Args: {
          p_activity: string
          p_apply?: boolean
          p_date: string
          p_ids: string[]
          p_site: string
        }
        Returns: undefined
      }
      set_workshop_period_tasks: {
        Args: {
          p_activity: string
          p_apply?: boolean
          p_end: string
          p_ids: string[]
          p_site: string
          p_start: string
        }
        Returns: undefined
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      site_material_issue_costs: {
        Args: { p_end: string; p_site_id: string; p_start: string }
        Returns: {
          cost: number
          id: string
          item_code: string
          item_name: string
          movement_date: string
          notes: string
          quantity: number
          unit: string
          unit_cost: number
          warehouse_name: string
        }[]
      }
      submit_employee_monthly_evaluation: {
        Args: {
          _employee_id: string
          _evaluation_month: string
          _score: number
        }
        Returns: {
          bonus_added: number
          evaluation_id: string
        }[]
      }
      submit_hiring_request: {
        Args: { p_job_title: string; p_name: string; p_phone: string }
        Returns: undefined
      }
      submit_site_work_plan: {
        Args: {
          p_applicant: string
          p_ctr_overrun_reason?: string
          p_date: string
          p_notes: string
          p_site: string
          p_specialties: Json
          p_submission: string
        }
        Returns: string
      }
      vehicle_passenger_attendance: {
        Args: { p_day: string }
        Returns: {
          active_assignment_id: string
          assigned: boolean
          employee_id: string
          employee_no: string
          full_name: string
          month_days: number
          present_today: boolean
          vehicle_id: string
          week_days: number
        }[]
      }
      verify_credential: { Args: { p_token: string }; Returns: Json }
      warehouse_balance_report: {
        Args: { _term?: string; _warehouse_id?: string }
        Returns: {
          by_warehouse: Json
          code: string
          id: string
          is_active: boolean
          kind: string
          min_qty: number
          name: string
          qty: number
          unit: string
          unit_cost: number
        }[]
      }
      warehouse_employee_search: {
        Args: { _term: string }
        Returns: {
          employee_no: string
          full_name: string
          id: string
        }[]
      }
      warehouse_metrics: {
        Args: Record<PropertyKey, never>
        Returns: {
          custody_qty: number
          low_count: number
          movement_count: number
          stock_value: number
        }[]
      }
      warehouse_stock_balances: {
        Args: Record<PropertyKey, never>
        Returns: {
          item_id: string
          last_movement_date: string
          qty: number
          warehouse_id: string
        }[]
      }
      warehouse_tool_custody: {
        Args: Record<PropertyKey, never>
        Returns: {
          employee_id: string
          employee_no: string
          full_name: string
          item_id: string
          last_issued_at: string
          qty: number
          warehouse_id: string
        }[]
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "hr"
        | "supervisor"
        | "data_entry"
        | "site_admin"
        | "department_manager"
        | "engineer"
        | "planning_officer"
        | "warehouse_keeper"
        | "procurement_officer"
        | "maintenance_manager"
        | "maintenance_admin"
        | "accountant"
        | "security_guard"
      day_status: "present" | "absent" | "leave" | "holiday" | "rest"
      device_status: "active" | "inactive" | "maintenance"
      employee_status: "active" | "inactive" | "terminated"
      form_kind: "attendance" | "overtime" | "leave" | "early_exit"
      form_role: "dept_manager" | "ceo" | "executor"
      form_status:
        | "pending_manager"
        | "pending_ceo"
        | "pending_execution"
        | "executed"
        | "rejected"
      upload_status: "pending" | "processing" | "completed" | "failed"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "hr",
        "supervisor",
        "data_entry",
        "site_admin",
        "department_manager",
        "engineer",
        "planning_officer",
        "warehouse_keeper",
        "procurement_officer",
        "maintenance_manager",
        "maintenance_admin",
        "accountant",
        "security_guard",
      ],
      day_status: ["present", "absent", "leave", "holiday", "rest"],
      device_status: ["active", "inactive", "maintenance"],
      employee_status: ["active", "inactive", "terminated"],
      form_kind: ["attendance", "overtime", "leave", "early_exit"],
      form_role: ["dept_manager", "ceo", "executor"],
      form_status: [
        "pending_manager",
        "pending_ceo",
        "pending_execution",
        "executed",
        "rejected",
      ],
      upload_status: ["pending", "processing", "completed", "failed"],
    },
  },
} as const
