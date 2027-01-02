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
      admin_activity_log: {
        Row: {
          action: string
          admin_user_id: string | null
          created_at: string
          error_message: string | null
          id: string
          ip_address: string | null
          new_value: Json | null
          old_value: Json | null
          resource_id: string | null
          resource_name: string | null
          resource_type: string
          session_id: string | null
          success: boolean | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_user_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          ip_address?: string | null
          new_value?: Json | null
          old_value?: Json | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type: string
          session_id?: string | null
          success?: boolean | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          admin_user_id?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          ip_address?: string | null
          new_value?: Json | null
          old_value?: Json | null
          resource_id?: string | null
          resource_name?: string | null
          resource_type?: string
          session_id?: string | null
          success?: boolean | null
          user_agent?: string | null
        }
        Relationships: []
      }
      admin_recovery_tokens: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          issued_by: string | null
          redeemed_ip: string | null
          target_email: string
          target_user_id: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: string
          issued_by?: string | null
          redeemed_ip?: string | null
          target_email: string
          target_user_id: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          issued_by?: string | null
          redeemed_ip?: string | null
          target_email?: string
          target_user_id?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: []
      }
      affiliate_click_cap_hits: {
        Row: {
          cap: string
          clicks: number
          first_at: string
          last_at: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          cap: string
          clicks?: number
          first_at?: string
          last_at?: string
          window_start: string
        }
        Update: {
          cap?: string
          clicks?: number
          first_at?: string
          last_at?: string
          window_start?: string
        }
        Relationships: []
      }
      affiliate_click_rate_limits: {
        Row: {
          hits: number
          ip_hash: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          hits?: number
          ip_hash: string
          window_start: string
        }
        Update: {
          hits?: number
          ip_hash?: string
          window_start?: string
        }
        Relationships: []
      }
      affiliate_clicks: {
        Row: {
          click_id: string
          clicked_at: string
          destination_host: string
          placement: string
          provider_id: string
          source_page: string
          test_id: string | null
          traffic_flag: string | null
        }
        ComputedFields: never
        Insert: {
          click_id: string
          clicked_at?: string
          destination_host: string
          placement: string
          provider_id: string
          source_page: string
          test_id?: string | null
          traffic_flag?: string | null
        }
        Update: {
          click_id?: string
          clicked_at?: string
          destination_host?: string
          placement?: string
          provider_id?: string
          source_page?: string
          test_id?: string | null
          traffic_flag?: string | null
        }
        Relationships: []
      }
      affiliate_conversions: {
        Row: {
          click_id: string | null
          commission_gbp: number | null
          converted_at: string
          id: string
          imported_at: string
          network_reference: string
          order_value_gbp: number | null
          provider_id: string
          source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          click_id?: string | null
          commission_gbp?: number | null
          converted_at: string
          id?: string
          imported_at?: string
          network_reference: string
          order_value_gbp?: number | null
          provider_id: string
          source?: string
          status?: string
        }
        Update: {
          click_id?: string | null
          commission_gbp?: number | null
          converted_at?: string
          id?: string
          imported_at?: string
          network_reference?: string
          order_value_gbp?: number | null
          provider_id?: string
          source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "affiliate_conversions_click_id_fkey"
            columns: ["click_id"]
            isOneToOne: false
            referencedRelation: "affiliate_clicks"
            referencedColumns: ["click_id"]
          },
        ]
      }
      ai_operation_logs: {
        Row: {
          cache_hit: boolean | null
          cost_usd: number | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          error_message: string | null
          error_type: string | null
          id: string
          input_tokens: number | null
          job_type: string
          latency_ms: number | null
          metadata: Json | null
          model: string | null
          output_tokens: number | null
          prompt_version: string | null
          session_id: string | null
          success: boolean | null
          total_tokens: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Update: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type?: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      ai_operation_logs_2025: {
        Row: {
          cache_hit: boolean | null
          cost_usd: number | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          error_message: string | null
          error_type: string | null
          id: string
          input_tokens: number | null
          job_type: string
          latency_ms: number | null
          metadata: Json | null
          model: string | null
          output_tokens: number | null
          prompt_version: string | null
          session_id: string | null
          success: boolean | null
          total_tokens: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Update: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type?: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      ai_operation_logs_2026: {
        Row: {
          cache_hit: boolean | null
          cost_usd: number | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          error_message: string | null
          error_type: string | null
          id: string
          input_tokens: number | null
          job_type: string
          latency_ms: number | null
          metadata: Json | null
          model: string | null
          output_tokens: number | null
          prompt_version: string | null
          session_id: string | null
          success: boolean | null
          total_tokens: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Update: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type?: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      ai_operation_logs_2027: {
        Row: {
          cache_hit: boolean | null
          cost_usd: number | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          error_message: string | null
          error_type: string | null
          id: string
          input_tokens: number | null
          job_type: string
          latency_ms: number | null
          metadata: Json | null
          model: string | null
          output_tokens: number | null
          prompt_version: string | null
          session_id: string | null
          success: boolean | null
          total_tokens: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Update: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type?: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      ai_operation_logs_2028: {
        Row: {
          cache_hit: boolean | null
          cost_usd: number | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          error_message: string | null
          error_type: string | null
          id: string
          input_tokens: number | null
          job_type: string
          latency_ms: number | null
          metadata: Json | null
          model: string | null
          output_tokens: number | null
          prompt_version: string | null
          session_id: string | null
          success: boolean | null
          total_tokens: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Update: {
          cache_hit?: boolean | null
          cost_usd?: number | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          input_tokens?: number | null
          job_type?: string
          latency_ms?: number | null
          metadata?: Json | null
          model?: string | null
          output_tokens?: number | null
          prompt_version?: string | null
          session_id?: string | null
          success?: boolean | null
          total_tokens?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      ai_prompt_versions: {
        Row: {
          content: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean | null
          job_type: string
          notes: string | null
          prompt_key: string
          version: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          job_type: string
          notes?: string | null
          prompt_key: string
          version: string
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean | null
          job_type?: string
          notes?: string | null
          prompt_key?: string
          version?: string
        }
        Relationships: []
      }
      ai_vector_index_log: {
        Row: {
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          index_name: string
          operation: string
          records_affected: number | null
          success: boolean | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          index_name: string
          operation: string
          records_affected?: number | null
          success?: boolean | null
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          index_name?: string
          operation?: string
          records_affected?: number | null
          success?: boolean | null
        }
        Relationships: []
      }
      alert_deliveries: {
        Row: {
          alert_type: string
          created_at: string
          error: string | null
          id: string
          outcome: string
          provider_status: number | null
          recipients: number
          sender: string | null
          subject: string
        }
        ComputedFields: never
        Insert: {
          alert_type: string
          created_at?: string
          error?: string | null
          id?: string
          outcome: string
          provider_status?: number | null
          recipients?: number
          sender?: string | null
          subject: string
        }
        Update: {
          alert_type?: string
          created_at?: string
          error?: string | null
          id?: string
          outcome?: string
          provider_status?: number | null
          recipients?: number
          sender?: string | null
          subject?: string
        }
        Relationships: []
      }
      api_rate_limits: {
        Row: {
          client_key: string
          created_at: string | null
          endpoint: string
          id: string
          request_count: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          client_key: string
          created_at?: string | null
          endpoint: string
          id?: string
          request_count?: number
          window_start: string
        }
        Update: {
          client_key?: string
          created_at?: string | null
          endpoint?: string
          id?: string
          request_count?: number
          window_start?: string
        }
        Relationships: []
      }
      apify_provider_configs: {
        Row: {
          created_at: string
          enabled: boolean
          globs: NonNullable<Json>
          id: string
          link_selector: string | null
          max_concurrency: number
          max_pages_per_crawl: number
          page_function: string
          provider_id: string
          start_urls: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          globs?: NonNullable<Json>
          id?: string
          link_selector?: string | null
          max_concurrency?: number
          max_pages_per_crawl?: number
          page_function: string
          provider_id: string
          start_urls?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          globs?: NonNullable<Json>
          id?: string
          link_selector?: string | null
          max_concurrency?: number
          max_pages_per_crawl?: number
          page_function?: string
          provider_id?: string
          start_urls?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          data_classification: string | null
          id: string
          ip_address: unknown
          new_data: Json | null
          old_data: Json | null
          purpose: string | null
          reason_code: string | null
          record_id: string | null
          siem_exported_at: string | null
          table_name: string
          user_agent: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          data_classification?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          purpose?: string | null
          reason_code?: string | null
          record_id?: string | null
          siem_exported_at?: string | null
          table_name: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          data_classification?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          purpose?: string | null
          reason_code?: string | null
          record_id?: string | null
          siem_exported_at?: string | null
          table_name?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      audit_retention_policy: {
        Row: {
          notes: string | null
          retention_days: number
          source: string
          time_column: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          notes?: string | null
          retention_days: number
          source: string
          time_column?: string
          updated_at?: string
        }
        Update: {
          notes?: string | null
          retention_days?: number
          source?: string
          time_column?: string
          updated_at?: string
        }
        Relationships: []
      }
      benchmark_cohort_policies: {
        Row: {
          clinical_governance_signed_off: boolean
          cohort_key: string
          created_at: string
          description: string | null
          dimensions: string[]
          id: string
          is_enabled: boolean
          minimum_cohort_size: number
          requires_explicit_consent: boolean
          small_cell_suppression_threshold: number
          statistical_governance_signed_off: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          clinical_governance_signed_off?: boolean
          cohort_key: string
          created_at?: string
          description?: string | null
          dimensions?: string[]
          id?: string
          is_enabled?: boolean
          minimum_cohort_size?: number
          requires_explicit_consent?: boolean
          small_cell_suppression_threshold?: number
          statistical_governance_signed_off?: boolean
          updated_at?: string
        }
        Update: {
          clinical_governance_signed_off?: boolean
          cohort_key?: string
          created_at?: string
          description?: string | null
          dimensions?: string[]
          id?: string
          is_enabled?: boolean
          minimum_cohort_size?: number
          requires_explicit_consent?: boolean
          small_cell_suppression_threshold?: number
          statistical_governance_signed_off?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      biomarker_audit_runs: {
        Row: {
          approved: boolean
          approved_at: string | null
          approved_by: string | null
          created_at: string
          delta: string
          id: string
          notes: string | null
          provider_id: string
          provider_test_id: string | null
          run_id: string
          scraped_biomarkers: Json | null
          scraped_count: number | null
          stored_count: number | null
          stored_list: Json | null
          test_name: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          delta: string
          id?: string
          notes?: string | null
          provider_id: string
          provider_test_id?: string | null
          run_id: string
          scraped_biomarkers?: Json | null
          scraped_count?: number | null
          stored_count?: number | null
          stored_list?: Json | null
          test_name: string
          url?: string | null
        }
        Update: {
          approved?: boolean
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          delta?: string
          id?: string
          notes?: string | null
          provider_id?: string
          provider_test_id?: string | null
          run_id?: string
          scraped_biomarkers?: Json | null
          scraped_count?: number | null
          stored_count?: number | null
          stored_list?: Json | null
          test_name?: string
          url?: string | null
        }
        Relationships: []
      }
      biomarker_category_map: {
        Row: {
          clinical_category: string
          consumer_category: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          clinical_category: string
          consumer_category: string
          created_at?: string
          id?: string
        }
        Update: {
          clinical_category?: string
          consumer_category?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      biomarker_hub: {
        Row: {
          abbreviation: string | null
          alternate_units: Json | null
          biomarker_code: string | null
          biomaterial: string | null
          body_system: string | null
          canonical_id: string | null
          category: string | null
          category_clinical: string | null
          category_consumer: string | null
          clinical_description: string | null
          clinical_significance: string | null
          clinical_tips: string[] | null
          created_at: string | null
          description_what: string | null
          description_why: string | null
          embedding: string | null
          entity_type: string
          icon: string | null
          id: string
          interpretation_guide: Json | null
          last_reviewed_at: string | null
          last_updated: string | null
          legacy_codes: string[] | null
          legacy_description: string | null
          legacy_embedding: string | null
          lifestyle_factors: string[] | null
          loinc_code: string | null
          name: string
          normal_range_female: string | null
          normal_range_male: string | null
          reference_ranges: Json | null
          related_articles: Json | null
          related_conditions: string[] | null
          related_tests: string[] | null
          reviewed_by: string | null
          snomed_code: string | null
          source_systems: string[] | null
          status: string
          symptoms_linked: string[] | null
          synonyms: string[] | null
          unit: string | null
          variant_content: NonNullable<Json>
          what_affects_it: string | null
          what_it_measures: string | null
          when_to_retest: string | null
          why_it_matters: string | null
        }
        ComputedFields: never
        Insert: {
          abbreviation?: string | null
          alternate_units?: Json | null
          biomarker_code?: string | null
          biomaterial?: string | null
          body_system?: string | null
          canonical_id?: string | null
          category?: string | null
          category_clinical?: string | null
          category_consumer?: string | null
          clinical_description?: string | null
          clinical_significance?: string | null
          clinical_tips?: string[] | null
          created_at?: string | null
          description_what?: string | null
          description_why?: string | null
          embedding?: string | null
          entity_type?: string
          icon?: string | null
          id?: string
          interpretation_guide?: Json | null
          last_reviewed_at?: string | null
          last_updated?: string | null
          legacy_codes?: string[] | null
          legacy_description?: string | null
          legacy_embedding?: string | null
          lifestyle_factors?: string[] | null
          loinc_code?: string | null
          name: string
          normal_range_female?: string | null
          normal_range_male?: string | null
          reference_ranges?: Json | null
          related_articles?: Json | null
          related_conditions?: string[] | null
          related_tests?: string[] | null
          reviewed_by?: string | null
          snomed_code?: string | null
          source_systems?: string[] | null
          status?: string
          symptoms_linked?: string[] | null
          synonyms?: string[] | null
          unit?: string | null
          variant_content?: NonNullable<Json>
          what_affects_it?: string | null
          what_it_measures?: string | null
          when_to_retest?: string | null
          why_it_matters?: string | null
        }
        Update: {
          abbreviation?: string | null
          alternate_units?: Json | null
          biomarker_code?: string | null
          biomaterial?: string | null
          body_system?: string | null
          canonical_id?: string | null
          category?: string | null
          category_clinical?: string | null
          category_consumer?: string | null
          clinical_description?: string | null
          clinical_significance?: string | null
          clinical_tips?: string[] | null
          created_at?: string | null
          description_what?: string | null
          description_why?: string | null
          embedding?: string | null
          entity_type?: string
          icon?: string | null
          id?: string
          interpretation_guide?: Json | null
          last_reviewed_at?: string | null
          last_updated?: string | null
          legacy_codes?: string[] | null
          legacy_description?: string | null
          legacy_embedding?: string | null
          lifestyle_factors?: string[] | null
          loinc_code?: string | null
          name?: string
          normal_range_female?: string | null
          normal_range_male?: string | null
          reference_ranges?: Json | null
          related_articles?: Json | null
          related_conditions?: string[] | null
          related_tests?: string[] | null
          reviewed_by?: string | null
          snomed_code?: string | null
          source_systems?: string[] | null
          status?: string
          symptoms_linked?: string[] | null
          synonyms?: string[] | null
          unit?: string | null
          variant_content?: NonNullable<Json>
          what_affects_it?: string | null
          what_it_measures?: string | null
          when_to_retest?: string | null
          why_it_matters?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "biomarker_hub_canonical_id_fkey"
            columns: ["canonical_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "biomarker_hub_canonical_id_fkey"
            columns: ["canonical_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarkers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biomarker_hub_canonical_id_fkey"
            columns: ["canonical_id"]
            isOneToOne: false
            referencedRelation: "biomarker_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biomarker_hub_canonical_id_fkey"
            columns: ["canonical_id"]
            isOneToOne: false
            referencedRelation: "biomarker_knowledge_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biomarker_hub_canonical_id_fkey"
            columns: ["canonical_id"]
            isOneToOne: false
            referencedRelation: "biomarker_library_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biomarker_hub_canonical_id_fkey"
            columns: ["canonical_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "biomarker_hub_canonical_id_fkey"
            columns: ["canonical_id"]
            isOneToOne: false
            referencedRelation: "biomarker_terminology_coverage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biomarker_hub_canonical_id_fkey"
            columns: ["canonical_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_canonical"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biomarker_hub_canonical_id_fkey"
            columns: ["canonical_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_library"
            referencedColumns: ["id"]
          },
        ]
      }
      biomarker_lock_state: {
        Row: {
          id: number
          key_hash: string
          locked_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          key_hash: string
          locked_at?: string
        }
        Update: {
          id?: number
          key_hash?: string
          locked_at?: string
        }
        Relationships: []
      }
      biomarker_readings: {
        Row: {
          appointment_id: string | null
          biomarker_name: string
          created_at: string | null
          id: string
          recorded_at: string
          reference_range_max: number | null
          reference_range_min: number | null
          status: string | null
          unit: string | null
          uploaded_test_result_id: string | null
          user_id: string
          value: number
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          biomarker_name: string
          created_at?: string | null
          id?: string
          recorded_at: string
          reference_range_max?: number | null
          reference_range_min?: number | null
          status?: string | null
          unit?: string | null
          uploaded_test_result_id?: string | null
          user_id: string
          value: number
        }
        Update: {
          appointment_id?: string | null
          biomarker_name?: string
          created_at?: string | null
          id?: string
          recorded_at?: string
          reference_range_max?: number | null
          reference_range_min?: number | null
          status?: string | null
          unit?: string | null
          uploaded_test_result_id?: string | null
          user_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "biomarker_readings_uploaded_test_result_id_fkey"
            columns: ["uploaded_test_result_id"]
            isOneToOne: false
            referencedRelation: "uploaded_test_results"
            referencedColumns: ["id"]
          },
        ]
      }
      blood_tests: {
        Row: {
          biomarker_count: number | null
          biomarkers_included: string[] | null
          categories: string[] | null
          collection_fee_amount: number | null
          collection_method: string | null
          created_at: string | null
          gender_specific: string | null
          goals: string[] | null
          id: string
          last_validated: string | null
          method: string | null
          name: string
          price: number | null
          provider: string
          sample_type: string | null
          sub_goals: string[] | null
          test_url: string | null
          total_expected_cost: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          biomarker_count?: number | null
          biomarkers_included?: string[] | null
          categories?: string[] | null
          collection_fee_amount?: number | null
          collection_method?: string | null
          created_at?: string | null
          gender_specific?: string | null
          goals?: string[] | null
          id?: string
          last_validated?: string | null
          method?: string | null
          name: string
          price?: number | null
          provider: string
          sample_type?: string | null
          sub_goals?: string[] | null
          test_url?: string | null
          total_expected_cost?: number | null
          updated_at?: string | null
        }
        Update: {
          biomarker_count?: number | null
          biomarkers_included?: string[] | null
          categories?: string[] | null
          collection_fee_amount?: number | null
          collection_method?: string | null
          created_at?: string | null
          gender_specific?: string | null
          goals?: string[] | null
          id?: string
          last_validated?: string | null
          method?: string | null
          name?: string
          price?: number | null
          provider?: string
          sample_type?: string | null
          sub_goals?: string[] | null
          test_url?: string | null
          total_expected_cost?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      categories: {
        Row: {
          color: string | null
          created_at: string
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          level: number
          metadata: NonNullable<Json>
          name: string
          parent_id: string | null
          path: unknown
          seo_description: string | null
          seo_title: string | null
          short_name: string | null
          slug: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          level?: number
          metadata?: NonNullable<Json>
          name: string
          parent_id?: string | null
          path?: unknown
          seo_description?: string | null
          seo_title?: string | null
          short_name?: string | null
          slug: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          level?: number
          metadata?: NonNullable<Json>
          name?: string
          parent_id?: string | null
          path?: unknown
          seo_description?: string | null
          seo_title?: string | null
          short_name?: string | null
          slug?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      category_aliases: {
        Row: {
          alias: string
          category_id: string
          created_at: string
          id: string
          match_type: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          alias: string
          category_id: string
          created_at?: string
          id?: string
          match_type?: string
          weight?: number
        }
        Update: {
          alias?: string
          category_id?: string
          created_at?: string
          id?: string
          match_type?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "category_aliases_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      category_pages: {
        Row: {
          label: string
          page_path: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          label: string
          page_path: string
          slug: string
        }
        Update: {
          label?: string
          page_path?: string
          slug?: string
        }
        Relationships: []
      }
      category_slug_redirects: {
        Row: {
          created_at: string
          from_slug: string
          id: string
          to_slug: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_slug: string
          id?: string
          to_slug: string
        }
        Update: {
          created_at?: string
          from_slug?: string
          id?: string
          to_slug?: string
        }
        Relationships: []
      }
      category_test_mapping: {
        Row: {
          category_id: string
          confidence: number
          created_at: string
          provider_test_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          confidence?: number
          created_at?: string
          provider_test_id: string
          source?: string
        }
        Update: {
          category_id?: string
          confidence?: number
          created_at?: string
          provider_test_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "category_test_mapping_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "category_test_mapping_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "category_test_mapping_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "api_v1_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "category_test_mapping_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "biomarker_data_quality"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "category_test_mapping_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "category_test_mapping_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "comparison_test_groups"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "category_test_mapping_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "provider_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "category_test_mapping_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "provider_tests_needing_rescrape"
            referencedColumns: ["provider_test_id"]
          },
        ]
      }
      clinical_biomarker_history: {
        Row: {
          ai_interpretation: string | null
          biomarker_code: string
          biomarker_name: string | null
          created_at: string
          id: string
          lab_name: string | null
          loinc_code: string | null
          recorded_at: string
          reference_range_max: number | null
          reference_range_min: number | null
          snomed_code: string | null
          source_type: string | null
          source_upload_id: string | null
          status: string | null
          trend_direction: string | null
          unit: string | null
          user_id: string
          value: number | null
        }
        ComputedFields: never
        Insert: {
          ai_interpretation?: string | null
          biomarker_code: string
          biomarker_name?: string | null
          created_at?: string
          id?: string
          lab_name?: string | null
          loinc_code?: string | null
          recorded_at: string
          reference_range_max?: number | null
          reference_range_min?: number | null
          snomed_code?: string | null
          source_type?: string | null
          source_upload_id?: string | null
          status?: string | null
          trend_direction?: string | null
          unit?: string | null
          user_id: string
          value?: number | null
        }
        Update: {
          ai_interpretation?: string | null
          biomarker_code?: string
          biomarker_name?: string | null
          created_at?: string
          id?: string
          lab_name?: string | null
          loinc_code?: string | null
          recorded_at?: string
          reference_range_max?: number | null
          reference_range_min?: number | null
          snomed_code?: string | null
          source_type?: string | null
          source_upload_id?: string | null
          status?: string | null
          trend_direction?: string | null
          unit?: string | null
          user_id?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "clinical_biomarker_history_source_upload_id_fkey"
            columns: ["source_upload_id"]
            isOneToOne: false
            referencedRelation: "clinical_patient_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      clinical_consent_records: {
        Row: {
          consent_type: string
          created_at: string
          expires_at: string | null
          granted: boolean
          granted_at: string | null
          id: string
          ip_hash: string | null
          metadata: Json | null
          revoked_at: string | null
          user_agent: string | null
          user_id: string
          version: string
          wording_hash: string | null
        }
        ComputedFields: never
        Insert: {
          consent_type: string
          created_at?: string
          expires_at?: string | null
          granted?: boolean
          granted_at?: string | null
          id?: string
          ip_hash?: string | null
          metadata?: Json | null
          revoked_at?: string | null
          user_agent?: string | null
          user_id: string
          version?: string
          wording_hash?: string | null
        }
        Update: {
          consent_type?: string
          created_at?: string
          expires_at?: string | null
          granted?: boolean
          granted_at?: string | null
          id?: string
          ip_hash?: string | null
          metadata?: Json | null
          revoked_at?: string | null
          user_agent?: string | null
          user_id?: string
          version?: string
          wording_hash?: string | null
        }
        Relationships: []
      }
      clinical_fhir_bundles: {
        Row: {
          bundle_json: NonNullable<Json>
          bundle_type: string
          created_at: string
          fhir_version: string | null
          id: string
          source_upload_id: string | null
          user_id: string
          validated: boolean | null
          validation_errors: Json | null
        }
        ComputedFields: never
        Insert: {
          bundle_json: NonNullable<Json>
          bundle_type: string
          created_at?: string
          fhir_version?: string | null
          id?: string
          source_upload_id?: string | null
          user_id: string
          validated?: boolean | null
          validation_errors?: Json | null
        }
        Update: {
          bundle_json?: NonNullable<Json>
          bundle_type?: string
          created_at?: string
          fhir_version?: string | null
          id?: string
          source_upload_id?: string | null
          user_id?: string
          validated?: boolean | null
          validation_errors?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "clinical_fhir_bundles_source_upload_id_fkey"
            columns: ["source_upload_id"]
            isOneToOne: false
            referencedRelation: "clinical_patient_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      clinical_gp_notifications: {
        Row: {
          content_summary: string | null
          created_at: string
          error_message: string | null
          fhir_bundle_id: string | null
          gp_name: string | null
          gp_practice_ods_code: string | null
          id: string
          notification_type: string
          scheduled_at: string | null
          sent_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content_summary?: string | null
          created_at?: string
          error_message?: string | null
          fhir_bundle_id?: string | null
          gp_name?: string | null
          gp_practice_ods_code?: string | null
          id?: string
          notification_type: string
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          content_summary?: string | null
          created_at?: string
          error_message?: string | null
          fhir_bundle_id?: string | null
          gp_name?: string | null
          gp_practice_ods_code?: string | null
          id?: string
          notification_type?: string
          scheduled_at?: string | null
          sent_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinical_gp_notifications_fhir_bundle_id_fkey"
            columns: ["fhir_bundle_id"]
            isOneToOne: false
            referencedRelation: "clinical_fhir_bundles"
            referencedColumns: ["id"]
          },
        ]
      }
      clinical_loinc_mappings: {
        Row: {
          biomarker_code: string | null
          biomarker_id: string | null
          code_source: string | null
          common_units: string[] | null
          component: string | null
          created_at: string
          id: string
          is_active: boolean | null
          is_primary: boolean
          loinc_code: string
          long_name: string
          method_type: string | null
          notes: string | null
          property: string | null
          release_version: string | null
          scale_type: string | null
          short_name: string | null
          system: string | null
          time_aspect: string | null
          updated_at: string
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          biomarker_code?: string | null
          biomarker_id?: string | null
          code_source?: string | null
          common_units?: string[] | null
          component?: string | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          is_primary?: boolean
          loinc_code: string
          long_name: string
          method_type?: string | null
          notes?: string | null
          property?: string | null
          release_version?: string | null
          scale_type?: string | null
          short_name?: string | null
          system?: string | null
          time_aspect?: string | null
          updated_at?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          biomarker_code?: string | null
          biomarker_id?: string | null
          code_source?: string | null
          common_units?: string[] | null
          component?: string | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          is_primary?: boolean
          loinc_code?: string
          long_name?: string
          method_type?: string | null
          notes?: string | null
          property?: string | null
          release_version?: string | null
          scale_type?: string | null
          short_name?: string | null
          system?: string | null
          time_aspect?: string | null
          updated_at?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clinical_loinc_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "clinical_loinc_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarkers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_loinc_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_loinc_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_knowledge_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_loinc_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_library_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_loinc_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "clinical_loinc_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_terminology_coverage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_loinc_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_canonical"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_loinc_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_library"
            referencedColumns: ["id"]
          },
        ]
      }
      clinical_patient_uploads: {
        Row: {
          consent_record_id: string | null
          created_at: string
          error_message: string | null
          file_ref: string | null
          file_size_bytes: number | null
          id: string
          mime_type: string | null
          original_filename: string | null
          processed_at: string | null
          source: string | null
          status: string
          upload_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consent_record_id?: string | null
          created_at?: string
          error_message?: string | null
          file_ref?: string | null
          file_size_bytes?: number | null
          id?: string
          mime_type?: string | null
          original_filename?: string | null
          processed_at?: string | null
          source?: string | null
          status?: string
          upload_type?: string
          user_id: string
        }
        Update: {
          consent_record_id?: string | null
          created_at?: string
          error_message?: string | null
          file_ref?: string | null
          file_size_bytes?: number | null
          id?: string
          mime_type?: string | null
          original_filename?: string | null
          processed_at?: string | null
          source?: string | null
          status?: string
          upload_type?: string
          user_id?: string
        }
        Relationships: []
      }
      clinical_reference_ranges: {
        Row: {
          age_max_years: number | null
          age_min_years: number | null
          biomarker_code: string
          created_at: string
          id: string
          is_active: boolean | null
          loinc_code: string | null
          max_value: number | null
          min_value: number | null
          population: string | null
          sex: string | null
          source: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          age_max_years?: number | null
          age_min_years?: number | null
          biomarker_code: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          loinc_code?: string | null
          max_value?: number | null
          min_value?: number | null
          population?: string | null
          sex?: string | null
          source?: string | null
          unit: string
        }
        Update: {
          age_max_years?: number | null
          age_min_years?: number | null
          biomarker_code?: string
          created_at?: string
          id?: string
          is_active?: boolean | null
          loinc_code?: string | null
          max_value?: number | null
          min_value?: number | null
          population?: string | null
          sex?: string | null
          source?: string | null
          unit?: string
        }
        Relationships: []
      }
      clinical_review_comments: {
        Row: {
          author_display_name: string | null
          author_registration: string | null
          author_user_id: string
          body: string
          created_at: string
          diagnostic_report_id: string | null
          id: string
          is_released: boolean
          observation_id: string | null
          organisation_id: string | null
          released_at: string | null
          superseded_by: string | null
        }
        ComputedFields: never
        Insert: {
          author_display_name?: string | null
          author_registration?: string | null
          author_user_id: string
          body: string
          created_at?: string
          diagnostic_report_id?: string | null
          id?: string
          is_released?: boolean
          observation_id?: string | null
          organisation_id?: string | null
          released_at?: string | null
          superseded_by?: string | null
        }
        Update: {
          author_display_name?: string | null
          author_registration?: string | null
          author_user_id?: string
          body?: string
          created_at?: string
          diagnostic_report_id?: string | null
          id?: string
          is_released?: boolean
          observation_id?: string | null
          organisation_id?: string | null
          released_at?: string | null
          superseded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clinical_review_comments_diagnostic_report_id_fkey"
            columns: ["diagnostic_report_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_review_comments_observation_id_fkey"
            columns: ["observation_id"]
            isOneToOne: false
            referencedRelation: "observations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_review_comments_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_review_comments_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "clinical_review_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      clinical_snomed_mappings: {
        Row: {
          biomarker_code: string | null
          biomarker_id: string | null
          biomarker_name: string | null
          category: string | null
          code_source: string | null
          created_at: string
          id: string
          is_active: boolean | null
          is_primary: boolean
          notes: string | null
          preferred_term: string
          release_version: string | null
          snomed_concept_id: string
          updated_at: string
          verification_status: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          biomarker_code?: string | null
          biomarker_id?: string | null
          biomarker_name?: string | null
          category?: string | null
          code_source?: string | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          is_primary?: boolean
          notes?: string | null
          preferred_term: string
          release_version?: string | null
          snomed_concept_id: string
          updated_at?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          biomarker_code?: string | null
          biomarker_id?: string | null
          biomarker_name?: string | null
          category?: string | null
          code_source?: string | null
          created_at?: string
          id?: string
          is_active?: boolean | null
          is_primary?: boolean
          notes?: string | null
          preferred_term?: string
          release_version?: string | null
          snomed_concept_id?: string
          updated_at?: string
          verification_status?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clinical_snomed_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "clinical_snomed_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarkers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_snomed_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_snomed_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_knowledge_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_snomed_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_library_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_snomed_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "clinical_snomed_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_terminology_coverage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_snomed_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_canonical"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinical_snomed_mappings_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_library"
            referencedColumns: ["id"]
          },
        ]
      }
      consumer_complaints: {
        Row: {
          acknowledged_at: string | null
          category: string
          consent_given_at: string
          created_at: string
          email: string
          first_seen_at: string | null
          id: string
          message: string
          name: string
          notified_at: string | null
          order_ref: string | null
          provider_name: string | null
          reference: string
        }
        Insert: {
          acknowledged_at?: string | null
          category: string
          consent_given_at: string
          created_at?: string
          email: string
          first_seen_at?: string | null
          id?: string
          message: string
          name: string
          notified_at?: string | null
          order_ref?: string | null
          provider_name?: string | null
          reference: string
        }
        Update: {
          acknowledged_at?: string | null
          category?: string
          consent_given_at?: string
          created_at?: string
          email?: string
          first_seen_at?: string | null
          id?: string
          message?: string
          name?: string
          notified_at?: string | null
          order_ref?: string | null
          provider_name?: string | null
          reference?: string
        }
        Relationships: []
      }
      cron_run_log: {
        Row: {
          created_at: string
          duration_ms: number | null
          error_message: string | null
          finished_at: string | null
          id: string
          job_name: string
          rows_affected: number | null
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          job_name: string
          rows_affected?: number | null
          started_at?: string
          status: string
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          finished_at?: string | null
          id?: string
          job_name?: string
          rows_affected?: number | null
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      csp_reports: {
        Row: {
          blocked_uri: string | null
          document_uri: string | null
          id: string
          ip_address: string | null
          received_at: string
          report: NonNullable<Json>
          user_agent: string | null
          violated_directive: string | null
        }
        ComputedFields: never
        Insert: {
          blocked_uri?: string | null
          document_uri?: string | null
          id?: string
          ip_address?: string | null
          received_at?: string
          report: NonNullable<Json>
          user_agent?: string | null
          violated_directive?: string | null
        }
        Update: {
          blocked_uri?: string | null
          document_uri?: string | null
          id?: string
          ip_address?: string | null
          received_at?: string
          report?: NonNullable<Json>
          user_agent?: string | null
          violated_directive?: string | null
        }
        Relationships: []
      }
      curated_test_profile_biomarkers: {
        Row: {
          biomarker_id: string
          created_at: string
          curated_test_profile_id: string
          display_order: number
          id: string
          is_core: boolean
        }
        ComputedFields: never
        Insert: {
          biomarker_id: string
          created_at?: string
          curated_test_profile_id: string
          display_order?: number
          id?: string
          is_core?: boolean
        }
        Update: {
          biomarker_id?: string
          created_at?: string
          curated_test_profile_id?: string
          display_order?: number
          id?: string
          is_core?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "curated_test_profile_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "curated_test_profile_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarkers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "curated_test_profile_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "curated_test_profile_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_knowledge_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "curated_test_profile_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_library_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "curated_test_profile_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "curated_test_profile_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_terminology_coverage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "curated_test_profile_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_canonical"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "curated_test_profile_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "curated_test_profile_biomarkers_curated_test_profile_id_fkey"
            columns: ["curated_test_profile_id"]
            isOneToOne: false
            referencedRelation: "curated_test_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      curated_test_profiles: {
        Row: {
          clinical_rationale: string | null
          created_at: string
          created_by: string | null
          id: string
          is_published: boolean
          name: string
          slug: string
          summary: string | null
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          clinical_rationale?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_published?: boolean
          name: string
          slug: string
          summary?: string | null
          updated_at?: string
          version?: number
        }
        Update: {
          clinical_rationale?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_published?: boolean
          name?: string
          slug?: string
          summary?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      data_access_requests: {
        Row: {
          completed_at: string | null
          data_package_url: string | null
          id: string
          notes: string | null
          request_type: string
          requested_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          data_package_url?: string | null
          id?: string
          notes?: string | null
          request_type: string
          requested_at?: string
          status?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          data_package_url?: string | null
          id?: string
          notes?: string | null
          request_type?: string
          requested_at?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      data_sharing_grants: {
        Row: {
          access_count: number
          access_token_hash: string
          created_at: string
          expires_at: string
          granted_at: string
          id: string
          last_accessed_at: string | null
          purpose: string
          recipient_email: string
          recipient_org: string | null
          revoked_at: string | null
          revoked_reason: string | null
          scope: NonNullable<Json>
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_count?: number
          access_token_hash: string
          created_at?: string
          expires_at?: string
          granted_at?: string
          id?: string
          last_accessed_at?: string | null
          purpose: string
          recipient_email: string
          recipient_org?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          scope?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_count?: number
          access_token_hash?: string
          created_at?: string
          expires_at?: string
          granted_at?: string
          id?: string
          last_accessed_at?: string | null
          purpose?: string
          recipient_email?: string
          recipient_org?: string | null
          revoked_at?: string | null
          revoked_reason?: string | null
          scope?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      diagnostic_reports: {
        Row: {
          adapter_id: string | null
          collected_at: string | null
          created_at: string
          external_id: string | null
          extraction_route: string | null
          extraction_version: string | null
          health_profile_id: string
          id: string
          laboratory_name: string | null
          ordering_organisation_id: string | null
          panel_name: string | null
          release_policy: Database["public"]["Enums"]["hi_release_policy"]
          released_at: string | null
          report_date: string | null
          resulted_at: string | null
          source_document_id: string | null
          status: Database["public"]["Enums"]["hi_report_status"]
          superseded_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adapter_id?: string | null
          collected_at?: string | null
          created_at?: string
          external_id?: string | null
          extraction_route?: string | null
          extraction_version?: string | null
          health_profile_id: string
          id?: string
          laboratory_name?: string | null
          ordering_organisation_id?: string | null
          panel_name?: string | null
          release_policy?: Database["public"]["Enums"]["hi_release_policy"]
          released_at?: string | null
          report_date?: string | null
          resulted_at?: string | null
          source_document_id?: string | null
          status?: Database["public"]["Enums"]["hi_report_status"]
          superseded_by?: string | null
          updated_at?: string
        }
        Update: {
          adapter_id?: string | null
          collected_at?: string | null
          created_at?: string
          external_id?: string | null
          extraction_route?: string | null
          extraction_version?: string | null
          health_profile_id?: string
          id?: string
          laboratory_name?: string | null
          ordering_organisation_id?: string | null
          panel_name?: string | null
          release_policy?: Database["public"]["Enums"]["hi_release_policy"]
          released_at?: string | null
          report_date?: string | null
          resulted_at?: string | null
          source_document_id?: string | null
          status?: Database["public"]["Enums"]["hi_report_status"]
          superseded_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_reports_adapter_id_fkey"
            columns: ["adapter_id"]
            isOneToOne: false
            referencedRelation: "ingestion_adapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_reports_health_profile_id_fkey"
            columns: ["health_profile_id"]
            isOneToOne: false
            referencedRelation: "health_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_reports_ordering_organisation_id_fkey"
            columns: ["ordering_organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_reports_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "source_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_reports_superseded_by_fkey"
            columns: ["superseded_by"]
            isOneToOne: false
            referencedRelation: "diagnostic_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      edge_function_logs: {
        Row: {
          created_at: string
          duration_ms: number | null
          error_message: string | null
          error_stack: string | null
          function_name: string
          http_status: number | null
          id: string
          invocation_id: string | null
          memory_mb: number | null
          request_size_bytes: number | null
          response_size_bytes: number | null
          status: string
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          error_stack?: string | null
          function_name: string
          http_status?: number | null
          id?: string
          invocation_id?: string | null
          memory_mb?: number | null
          request_size_bytes?: number | null
          response_size_bytes?: number | null
          status: string
          triggered_by?: string | null
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          error_stack?: string | null
          function_name?: string
          http_status?: number | null
          id?: string
          invocation_id?: string | null
          memory_mb?: number | null
          request_size_bytes?: number | null
          response_size_bytes?: number | null
          status?: string
          triggered_by?: string | null
        }
        Relationships: []
      }
      encryption_keys: {
        Row: {
          activated_at: string | null
          alg: string
          created_at: string
          kid: string
          notes: string | null
          purpose: string
          retired_at: string | null
          rotated_from: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          alg?: string
          created_at?: string
          kid: string
          notes?: string | null
          purpose: string
          retired_at?: string | null
          rotated_from?: string | null
          status?: string
        }
        Update: {
          activated_at?: string | null
          alg?: string
          created_at?: string
          kid?: string
          notes?: string | null
          purpose?: string
          retired_at?: string | null
          rotated_from?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "encryption_keys_rotated_from_fkey"
            columns: ["rotated_from"]
            isOneToOne: false
            referencedRelation: "encryption_keys"
            referencedColumns: ["kid"]
          },
        ]
      }
      engine_audit_log: {
        Row: {
          actor: string | null
          created_at: string
          id: string
          message: string | null
          metadata: Json | null
          run_id: string | null
          scope: string | null
          skill: string
          stage: string
          status: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          created_at?: string
          id?: string
          message?: string | null
          metadata?: Json | null
          run_id?: string | null
          scope?: string | null
          skill: string
          stage: string
          status: string
        }
        Update: {
          actor?: string | null
          created_at?: string
          id?: string
          message?: string | null
          metadata?: Json | null
          run_id?: string | null
          scope?: string | null
          skill?: string
          stage?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "engine_audit_log_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "engine_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      engine_checkpoints: {
        Row: {
          created_at: string
          created_by: string | null
          files: NonNullable<Json>
          id: string
          note: string
          snapshot: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          files?: NonNullable<Json>
          id: string
          note: string
          snapshot?: Json | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          files?: NonNullable<Json>
          id?: string
          note?: string
          snapshot?: Json | null
        }
        Relationships: []
      }
      engine_freezes: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          id: string
          path: string
          reason: string
          unfreeze_reason: string | null
          unfrozen_at: string | null
          unfrozen_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          path: string
          reason: string
          unfreeze_reason?: string | null
          unfrozen_at?: string | null
          unfrozen_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          path?: string
          reason?: string
          unfreeze_reason?: string | null
          unfrozen_at?: string | null
          unfrozen_by?: string | null
        }
        Relationships: []
      }
      engine_runs: {
        Row: {
          command: string
          completed_at: string | null
          created_by: string | null
          current_stage: string
          id: string
          notes: string | null
          parser: string
          result: Json | null
          scope: string | null
          skill: string
          stages: NonNullable<Json>
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          command: string
          completed_at?: string | null
          created_by?: string | null
          current_stage?: string
          id?: string
          notes?: string | null
          parser?: string
          result?: Json | null
          scope?: string | null
          skill: string
          stages?: NonNullable<Json>
          started_at?: string
          status?: string
        }
        Update: {
          command?: string
          completed_at?: string | null
          created_by?: string | null
          current_stage?: string
          id?: string
          notes?: string | null
          parser?: string
          result?: Json | null
          scope?: string | null
          skill?: string
          stages?: NonNullable<Json>
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      favorites: {
        Row: {
          category: string
          created_at: string
          id: string
          name: string | null
          price: number | null
          provider: string
          test_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          name?: string | null
          price?: number | null
          provider: string
          test_id: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          name?: string | null
          price?: number | null
          provider?: string
          test_id?: string
          user_id?: string
        }
        Relationships: []
      }
      fhir_export_jobs: {
        Row: {
          completed_at: string | null
          created_at: string
          error_message: string | null
          expires_at: string
          id: string
          output: Json | null
          request_params: NonNullable<Json>
          requested_at: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          expires_at?: string
          id?: string
          output?: Json | null
          request_params?: NonNullable<Json>
          requested_at?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          expires_at?: string
          id?: string
          output?: Json | null
          request_params?: NonNullable<Json>
          requested_at?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      funnel_events: {
        Row: {
          anonymous_id: string | null
          created_at: string
          currency: string | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          funnel_stage: string
          id: string
          provider_id: string | null
          revenue_amount: number | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage?: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      funnel_events_2025: {
        Row: {
          anonymous_id: string | null
          created_at: string
          currency: string | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          funnel_stage: string
          id: string
          provider_id: string | null
          revenue_amount: number | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage?: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      funnel_events_2026: {
        Row: {
          anonymous_id: string | null
          created_at: string
          currency: string | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          funnel_stage: string
          id: string
          provider_id: string | null
          revenue_amount: number | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage?: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      funnel_events_2027: {
        Row: {
          anonymous_id: string | null
          created_at: string
          currency: string | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          funnel_stage: string
          id: string
          provider_id: string | null
          revenue_amount: number | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage?: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      funnel_events_2028: {
        Row: {
          anonymous_id: string | null
          created_at: string
          currency: string | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          funnel_stage: string
          id: string
          provider_id: string | null
          revenue_amount: number | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          currency?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          funnel_stage?: string
          id?: string
          provider_id?: string | null
          revenue_amount?: number | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      health_insights: {
        Row: {
          action_items: string[] | null
          created_at: string
          created_by: string | null
          description: string
          expires_at: string | null
          id: string
          insight_type: string
          is_read: boolean | null
          priority: string | null
          related_biomarkers: string[] | null
          related_test_results: string[] | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_items?: string[] | null
          created_at?: string
          created_by?: string | null
          description: string
          expires_at?: string | null
          id?: string
          insight_type: string
          is_read?: boolean | null
          priority?: string | null
          related_biomarkers?: string[] | null
          related_test_results?: string[] | null
          title: string
          user_id: string
        }
        Update: {
          action_items?: string[] | null
          created_at?: string
          created_by?: string | null
          description?: string
          expires_at?: string | null
          id?: string
          insight_type?: string
          is_read?: boolean | null
          priority?: string | null
          related_biomarkers?: string[] | null
          related_test_results?: string[] | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      health_profiles: {
        Row: {
          created_at: string
          display_name: string | null
          id: string
          is_primary: boolean
          relationship: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          id?: string
          is_primary?: boolean
          relationship?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          id?: string
          is_primary?: boolean
          relationship?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      health_queries: {
        Row: {
          age: number | null
          ai_response: Json | null
          created_at: string
          gender: string | null
          id: string
          query_text: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          ai_response?: Json | null
          created_at?: string
          gender?: string | null
          id?: string
          query_text: string
          updated_at?: string
          user_id: string
        }
        Update: {
          age?: number | null
          ai_response?: Json | null
          created_at?: string
          gender?: string | null
          id?: string
          query_text?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      image_audit_results: {
        Row: {
          checked_at: string
          final_url: string | null
          http_status: number | null
          id: string
          image_check: string
          name_match: boolean | null
          name_match_ratio: number | null
          notes: string | null
          provider_id: string
          provider_test_id: string
          test_name: string
          url_status: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          final_url?: string | null
          http_status?: number | null
          id?: string
          image_check: string
          name_match?: boolean | null
          name_match_ratio?: number | null
          notes?: string | null
          provider_id: string
          provider_test_id: string
          test_name: string
          url_status: string
        }
        Update: {
          checked_at?: string
          final_url?: string | null
          http_status?: number | null
          id?: string
          image_check?: string
          name_match?: boolean | null
          name_match_ratio?: number | null
          notes?: string | null
          provider_id?: string
          provider_test_id?: string
          test_name?: string
          url_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "image_audit_results_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: true
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "image_audit_results_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: true
            referencedRelation: "api_v1_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "image_audit_results_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: true
            referencedRelation: "biomarker_data_quality"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "image_audit_results_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: true
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "image_audit_results_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: true
            referencedRelation: "comparison_test_groups"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "image_audit_results_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: true
            referencedRelation: "provider_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "image_audit_results_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: true
            referencedRelation: "provider_tests_needing_rescrape"
            referencedColumns: ["provider_test_id"]
          },
        ]
      }
      ingestion_adapters: {
        Row: {
          adapter_key: string
          created_at: string
          default_release_policy: Database["public"]["Enums"]["hi_release_policy"]
          display_name: string
          id: string
          kind: Database["public"]["Enums"]["hi_adapter_kind"]
          notes: string | null
          status: Database["public"]["Enums"]["hi_adapter_status"]
          supports_bulk_export: boolean
          supports_source_document: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adapter_key: string
          created_at?: string
          default_release_policy?: Database["public"]["Enums"]["hi_release_policy"]
          display_name: string
          id?: string
          kind: Database["public"]["Enums"]["hi_adapter_kind"]
          notes?: string | null
          status?: Database["public"]["Enums"]["hi_adapter_status"]
          supports_bulk_export?: boolean
          supports_source_document?: boolean
          updated_at?: string
        }
        Update: {
          adapter_key?: string
          created_at?: string
          default_release_policy?: Database["public"]["Enums"]["hi_release_policy"]
          display_name?: string
          id?: string
          kind?: Database["public"]["Enums"]["hi_adapter_kind"]
          notes?: string | null
          status?: Database["public"]["Enums"]["hi_adapter_status"]
          supports_bulk_export?: boolean
          supports_source_document?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      ingestion_events: {
        Row: {
          adapter_id: string
          diagnostic_report_id: string | null
          error_message: string | null
          event_type: string
          external_event_id: string | null
          id: string
          processed_at: string | null
          processing_status: string
          received_at: string
          signature_verified: boolean
        }
        ComputedFields: never
        Insert: {
          adapter_id: string
          diagnostic_report_id?: string | null
          error_message?: string | null
          event_type: string
          external_event_id?: string | null
          id?: string
          processed_at?: string | null
          processing_status?: string
          received_at?: string
          signature_verified?: boolean
        }
        Update: {
          adapter_id?: string
          diagnostic_report_id?: string | null
          error_message?: string | null
          event_type?: string
          external_event_id?: string | null
          id?: string
          processed_at?: string | null
          processing_status?: string
          received_at?: string
          signature_verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "ingestion_events_adapter_id_fkey"
            columns: ["adapter_id"]
            isOneToOne: false
            referencedRelation: "ingestion_adapters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ingestion_events_diagnostic_report_id_fkey"
            columns: ["diagnostic_report_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      known_scrape_junk_labels: {
        Row: {
          added_at: string
          label: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          label: string
          reason: string
        }
        Update: {
          added_at?: string
          label?: string
          reason?: string
        }
        Relationships: []
      }
      landing_signups: {
        Row: {
          consent_given: boolean
          consent_ip: unknown
          consent_text_version: string
          consent_user_agent: string | null
          created_at: string
          email: string
          first_name: string
          id: string
          interests: string[]
          page_source: string
          referrer_host: string | null
          unsubscribed_at: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
        }
        ComputedFields: never
        Insert: {
          consent_given: boolean
          consent_ip?: unknown
          consent_text_version: string
          consent_user_agent?: string | null
          created_at?: string
          email: string
          first_name: string
          id?: string
          interests: string[]
          page_source?: string
          referrer_host?: string | null
          unsubscribed_at?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Update: {
          consent_given?: boolean
          consent_ip?: unknown
          consent_text_version?: string
          consent_user_agent?: string | null
          created_at?: string
          email?: string
          first_name?: string
          id?: string
          interests?: string[]
          page_source?: string
          referrer_host?: string | null
          unsubscribed_at?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Relationships: []
      }
      live_comparison_panels: {
        Row: {
          created_at: string
          display_order: number
          id: string
          last_scraped_at: string | null
          panel_name: string
          rows: NonNullable<Json>
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_order?: number
          id?: string
          last_scraped_at?: string | null
          panel_name: string
          rows?: NonNullable<Json>
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_order?: number
          id?: string
          last_scraped_at?: string | null
          panel_name?: string
          rows?: NonNullable<Json>
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      lola_health_products: {
        Row: {
          areas_covered: string[] | null
          created_at: string
          id: string
          price_gbp: number | null
          product_name: string
          product_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          areas_covered?: string[] | null
          created_at?: string
          id?: string
          price_gbp?: number | null
          product_name: string
          product_url?: string | null
          updated_at?: string
        }
        Update: {
          areas_covered?: string[] | null
          created_at?: string
          id?: string
          price_gbp?: number | null
          product_name?: string
          product_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      mfa_backup_codes: {
        Row: {
          code_hash: string
          created_at: string
          hash_algorithm: string
          hash_iterations: number | null
          hash_salt: string | null
          id: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          hash_algorithm?: string
          hash_iterations?: number | null
          hash_salt?: string | null
          id?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          hash_algorithm?: string
          hash_iterations?: number | null
          hash_salt?: string | null
          id?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      mhc_feed_requests: {
        Row: {
          feed_url: string
          request_id: number
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          feed_url: string
          request_id: number
          requested_at?: string
        }
        Update: {
          feed_url?: string
          request_id?: number
          requested_at?: string
        }
        Relationships: []
      }
      mhc_manual_runs: {
        Row: {
          answered_at: string | null
          error: string | null
          id: number
          job_name: string
          provider_id: string
          request_id: number | null
          requested_at: string
          requested_by: string | null
          run_after: string
          sent_at: string | null
          status_code: number | null
          timed_out: boolean | null
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          error?: string | null
          id?: never
          job_name: string
          provider_id: string
          request_id?: number | null
          requested_at?: string
          requested_by?: string | null
          run_after: string
          sent_at?: string | null
          status_code?: number | null
          timed_out?: boolean | null
        }
        Update: {
          answered_at?: string | null
          error?: string | null
          id?: never
          job_name?: string
          provider_id?: string
          request_id?: number | null
          requested_at?: string
          requested_by?: string | null
          run_after?: string
          sent_at?: string | null
          status_code?: number | null
          timed_out?: boolean | null
        }
        Relationships: []
      }
      newsletter_subscribers: {
        Row: {
          confirm_expires_at: string | null
          confirm_links: Json
          confirm_requests_count: number
          confirm_requests_since: string | null
          confirmed_at: string | null
          consent_ip: unknown
          consent_user_agent: string | null
          created_at: string
          email: string
          id: string
          pending_expired_at: string | null
          source: string | null
          status: string
          subscribed_at: string
          unsubscribe_token: string
          unsubscribed_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confirm_expires_at?: string | null
          confirm_links?: Json
          confirm_requests_count?: number
          confirm_requests_since?: string | null
          confirmed_at?: string | null
          consent_ip?: unknown
          consent_user_agent?: string | null
          created_at?: string
          email: string
          id?: string
          pending_expired_at?: never
          source?: string | null
          status?: string
          subscribed_at?: string
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Update: {
          confirm_expires_at?: string | null
          confirm_links?: Json
          confirm_requests_count?: number
          confirm_requests_since?: string | null
          confirmed_at?: string | null
          consent_ip?: unknown
          consent_user_agent?: string | null
          created_at?: string
          email?: string
          id?: string
          pending_expired_at?: never
          source?: string | null
          status?: string
          subscribed_at?: string
          unsubscribe_token?: string
          unsubscribed_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      notification_channel_preferences: {
        Row: {
          channel: Database["public"]["Enums"]["hi_notification_channel"]
          consent_record_id: string | null
          created_at: string
          destination_hint: string | null
          event_type: string
          id: string
          is_enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel: Database["public"]["Enums"]["hi_notification_channel"]
          consent_record_id?: string | null
          created_at?: string
          destination_hint?: string | null
          event_type: string
          id?: string
          is_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["hi_notification_channel"]
          consent_record_id?: string | null
          created_at?: string
          destination_hint?: string | null
          event_type?: string
          id?: string
          is_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_channel_preferences_consent_record_id_fkey"
            columns: ["consent_record_id"]
            isOneToOne: false
            referencedRelation: "clinical_consent_records"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_events: {
        Row: {
          channel: Database["public"]["Enums"]["hi_notification_channel"]
          created_at: string
          delivered_at: string | null
          dispatched_at: string | null
          error_message: string | null
          event_type: string
          failed_at: string | null
          health_profile_id: string | null
          id: string
          provider_message_id: string | null
          status: Database["public"]["Enums"]["hi_notification_status"]
          subject: string | null
          suppression_reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel: Database["public"]["Enums"]["hi_notification_channel"]
          created_at?: string
          delivered_at?: string | null
          dispatched_at?: string | null
          error_message?: string | null
          event_type: string
          failed_at?: string | null
          health_profile_id?: string | null
          id?: string
          provider_message_id?: string | null
          status?: Database["public"]["Enums"]["hi_notification_status"]
          subject?: string | null
          suppression_reason?: string | null
          user_id: string
        }
        Update: {
          channel?: Database["public"]["Enums"]["hi_notification_channel"]
          created_at?: string
          delivered_at?: string | null
          dispatched_at?: string | null
          error_message?: string | null
          event_type?: string
          failed_at?: string | null
          health_profile_id?: string | null
          id?: string
          provider_message_id?: string | null
          status?: Database["public"]["Enums"]["hi_notification_status"]
          subject?: string | null
          suppression_reason?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_events_health_profile_id_fkey"
            columns: ["health_profile_id"]
            isOneToOne: false
            referencedRelation: "health_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_history: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          notification_category: string
          notification_type: string
          recipient: string
          sent_at: string | null
          status: string
          subject: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          notification_category: string
          notification_type: string
          recipient: string
          sent_at?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          notification_category?: string
          notification_type?: string
          recipient?: string
          sent_at?: string | null
          status?: string
          subject?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      observation_reference_ranges: {
        Row: {
          applies_to: string | null
          captured_at: string
          cycle_phase: Database["public"]["Enums"]["hi_cycle_phase"] | null
          id: string
          observation_id: string
          range_high: number | null
          range_low: number | null
          range_text: string | null
          source: string
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          applies_to?: string | null
          captured_at?: string
          cycle_phase?: Database["public"]["Enums"]["hi_cycle_phase"] | null
          id?: string
          observation_id: string
          range_high?: number | null
          range_low?: number | null
          range_text?: string | null
          source?: string
          unit?: string | null
        }
        Update: {
          applies_to?: string | null
          captured_at?: string
          cycle_phase?: Database["public"]["Enums"]["hi_cycle_phase"] | null
          id?: string
          observation_id?: string
          range_high?: number | null
          range_low?: number | null
          range_text?: string | null
          source?: string
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "observation_reference_ranges_observation_id_fkey"
            columns: ["observation_id"]
            isOneToOne: false
            referencedRelation: "observations"
            referencedColumns: ["id"]
          },
        ]
      }
      observations: {
        Row: {
          biomarker_id: string | null
          canonical_unit: string | null
          canonical_value: number | null
          collected_at: string | null
          created_at: string
          created_by: string | null
          cycle_day: number | null
          cycle_phase: Database["public"]["Enums"]["hi_cycle_phase"]
          diagnostic_report_id: string
          extraction_confidence: number | null
          extraction_method: Database["public"]["Enums"]["hi_extraction_method"]
          health_profile_id: string
          hormone_medication_context: string | null
          id: string
          laboratory_name: string | null
          menstrual_status: Database["public"]["Enums"]["hi_menstrual_status"]
          method: string | null
          resulted_at: string | null
          source_biomarker_label: string | null
          source_document_id: string | null
          source_flag: string | null
          source_page: number | null
          source_reference_high: number | null
          source_reference_low: number | null
          source_reference_text: string | null
          source_text: string | null
          source_unit: string | null
          source_value: string
          source_value_numeric: number | null
          specimen_id: string | null
          supersedes_observation_id: string | null
          updated_at: string
          validation_status: Database["public"]["Enums"]["hi_validation_status"]
          value_type: Database["public"]["Enums"]["hi_value_type"]
          verification_status: Database["public"]["Enums"]["hi_verification_status"]
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          biomarker_id?: string | null
          canonical_unit?: string | null
          canonical_value?: number | null
          collected_at?: string | null
          created_at?: string
          created_by?: string | null
          cycle_day?: number | null
          cycle_phase?: Database["public"]["Enums"]["hi_cycle_phase"]
          diagnostic_report_id: string
          extraction_confidence?: number | null
          extraction_method?: Database["public"]["Enums"]["hi_extraction_method"]
          health_profile_id: string
          hormone_medication_context?: string | null
          id?: string
          laboratory_name?: string | null
          menstrual_status?: Database["public"]["Enums"]["hi_menstrual_status"]
          method?: string | null
          resulted_at?: string | null
          source_biomarker_label?: string | null
          source_document_id?: string | null
          source_flag?: string | null
          source_page?: number | null
          source_reference_high?: number | null
          source_reference_low?: number | null
          source_reference_text?: string | null
          source_text?: string | null
          source_unit?: string | null
          source_value: string
          source_value_numeric?: number | null
          specimen_id?: string | null
          supersedes_observation_id?: string | null
          updated_at?: string
          validation_status?: Database["public"]["Enums"]["hi_validation_status"]
          value_type?: Database["public"]["Enums"]["hi_value_type"]
          verification_status?: Database["public"]["Enums"]["hi_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          biomarker_id?: string | null
          canonical_unit?: string | null
          canonical_value?: number | null
          collected_at?: string | null
          created_at?: string
          created_by?: string | null
          cycle_day?: number | null
          cycle_phase?: Database["public"]["Enums"]["hi_cycle_phase"]
          diagnostic_report_id?: string
          extraction_confidence?: number | null
          extraction_method?: Database["public"]["Enums"]["hi_extraction_method"]
          health_profile_id?: string
          hormone_medication_context?: string | null
          id?: string
          laboratory_name?: string | null
          menstrual_status?: Database["public"]["Enums"]["hi_menstrual_status"]
          method?: string | null
          resulted_at?: string | null
          source_biomarker_label?: string | null
          source_document_id?: string | null
          source_flag?: string | null
          source_page?: number | null
          source_reference_high?: number | null
          source_reference_low?: number | null
          source_reference_text?: string | null
          source_text?: string | null
          source_unit?: string | null
          source_value?: string
          source_value_numeric?: number | null
          specimen_id?: string | null
          supersedes_observation_id?: string | null
          updated_at?: string
          validation_status?: Database["public"]["Enums"]["hi_validation_status"]
          value_type?: Database["public"]["Enums"]["hi_value_type"]
          verification_status?: Database["public"]["Enums"]["hi_verification_status"]
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "observations_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "observations_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarkers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_knowledge_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_library_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "observations_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_terminology_coverage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_canonical"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_diagnostic_report_id_fkey"
            columns: ["diagnostic_report_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_health_profile_id_fkey"
            columns: ["health_profile_id"]
            isOneToOne: false
            referencedRelation: "health_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "source_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_specimen_id_fkey"
            columns: ["specimen_id"]
            isOneToOne: false
            referencedRelation: "specimens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "observations_supersedes_observation_id_fkey"
            columns: ["supersedes_observation_id"]
            isOneToOne: false
            referencedRelation: "observations"
            referencedColumns: ["id"]
          },
        ]
      }
      operational_alerts: {
        Row: {
          alert_key: string | null
          alert_type: string
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          first_seen_at: string
          id: string
          is_resolved: boolean | null
          last_seen_at: string
          message: string
          metadata: Json | null
          occurrence_count: number | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          source: string
          title: string
        }
        ComputedFields: never
        Insert: {
          alert_key?: string | null
          alert_type: string
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          first_seen_at?: string
          id?: string
          is_resolved?: boolean | null
          last_seen_at?: string
          message: string
          metadata?: Json | null
          occurrence_count?: number | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          source: string
          title: string
        }
        Update: {
          alert_key?: string | null
          alert_type?: string
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          first_seen_at?: string
          id?: string
          is_resolved?: boolean | null
          last_seen_at?: string
          message?: string
          metadata?: Json | null
          occurrence_count?: number | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          source?: string
          title?: string
        }
        Relationships: []
      }
      orders: {
        Row: {
          id: string
          name: string | null
          order_date: string
          price: number | null
          provider: string
          result_date: string | null
          result_url: string | null
          status: string
          test_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name?: string | null
          order_date?: string
          price?: number | null
          provider: string
          result_date?: string | null
          result_url?: string | null
          status?: string
          test_id: string
          user_id: string
        }
        Update: {
          id?: string
          name?: string | null
          order_date?: string
          price?: number | null
          provider?: string
          result_date?: string | null
          result_url?: string | null
          status?: string
          test_id?: string
          user_id?: string
        }
        Relationships: []
      }
      organisation_members: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          organisation_id: string
          professional_registration: string | null
          role: Database["public"]["Enums"]["hi_org_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          organisation_id: string
          professional_registration?: string | null
          role?: Database["public"]["Enums"]["hi_org_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          organisation_id?: string
          professional_registration?: string | null
          role?: Database["public"]["Enums"]["hi_org_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organisation_members_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      organisations: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          registration_body: string | null
          registration_number: string | null
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          registration_body?: string | null
          registration_number?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          registration_body?: string | null
          registration_number?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      os_plugin_settings: {
        Row: {
          config: NonNullable<Json>
          enabled: boolean
          plugin_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          enabled?: boolean
          plugin_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          enabled?: boolean
          plugin_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      os_plugin_snapshots: {
        Row: {
          dataset: string
          fetched_at: string
          payload: NonNullable<Json>
          period_end: string | null
          period_start: string | null
          plugin_id: string
        }
        ComputedFields: never
        Insert: {
          dataset: string
          fetched_at?: string
          payload: NonNullable<Json>
          period_end?: string | null
          period_start?: string | null
          plugin_id: string
        }
        Update: {
          dataset?: string
          fetched_at?: string
          payload?: NonNullable<Json>
          period_end?: string | null
          period_start?: string | null
          plugin_id?: string
        }
        Relationships: []
      }
      os_plugin_sync_log: {
        Row: {
          finished_at: string | null
          id: number
          message: string | null
          plugin_id: string
          records: number | null
          started_at: string
          status: string
          trigger: string
        }
        ComputedFields: never
        Insert: {
          finished_at?: string | null
          id?: never
          message?: string | null
          plugin_id: string
          records?: number | null
          started_at?: string
          status: string
          trigger: string
        }
        Update: {
          finished_at?: string | null
          id?: never
          message?: string | null
          plugin_id?: string
          records?: number | null
          started_at?: string
          status?: string
          trigger?: string
        }
        Relationships: []
      }
      platform_metrics: {
        Row: {
          component: string
          environment: string | null
          id: string
          metric_name: string
          metric_unit: string | null
          metric_value: number
          recorded_at: string
          tags: Json | null
        }
        ComputedFields: never
        Insert: {
          component: string
          environment?: string | null
          id?: string
          metric_name: string
          metric_unit?: string | null
          metric_value: number
          recorded_at?: string
          tags?: Json | null
        }
        Update: {
          component?: string
          environment?: string | null
          id?: string
          metric_name?: string
          metric_unit?: string | null
          metric_value?: number
          recorded_at?: string
          tags?: Json | null
        }
        Relationships: []
      }
      platform_metrics_2025: {
        Row: {
          component: string
          environment: string | null
          id: string
          metric_name: string
          metric_unit: string | null
          metric_value: number
          recorded_at: string
          tags: Json | null
        }
        ComputedFields: never
        Insert: {
          component: string
          environment?: string | null
          id?: string
          metric_name: string
          metric_unit?: string | null
          metric_value: number
          recorded_at?: string
          tags?: Json | null
        }
        Update: {
          component?: string
          environment?: string | null
          id?: string
          metric_name?: string
          metric_unit?: string | null
          metric_value?: number
          recorded_at?: string
          tags?: Json | null
        }
        Relationships: []
      }
      platform_metrics_2026: {
        Row: {
          component: string
          environment: string | null
          id: string
          metric_name: string
          metric_unit: string | null
          metric_value: number
          recorded_at: string
          tags: Json | null
        }
        ComputedFields: never
        Insert: {
          component: string
          environment?: string | null
          id?: string
          metric_name: string
          metric_unit?: string | null
          metric_value: number
          recorded_at?: string
          tags?: Json | null
        }
        Update: {
          component?: string
          environment?: string | null
          id?: string
          metric_name?: string
          metric_unit?: string | null
          metric_value?: number
          recorded_at?: string
          tags?: Json | null
        }
        Relationships: []
      }
      platform_metrics_2027: {
        Row: {
          component: string
          environment: string | null
          id: string
          metric_name: string
          metric_unit: string | null
          metric_value: number
          recorded_at: string
          tags: Json | null
        }
        ComputedFields: never
        Insert: {
          component: string
          environment?: string | null
          id?: string
          metric_name: string
          metric_unit?: string | null
          metric_value: number
          recorded_at?: string
          tags?: Json | null
        }
        Update: {
          component?: string
          environment?: string | null
          id?: string
          metric_name?: string
          metric_unit?: string | null
          metric_value?: number
          recorded_at?: string
          tags?: Json | null
        }
        Relationships: []
      }
      platform_metrics_2028: {
        Row: {
          component: string
          environment: string | null
          id: string
          metric_name: string
          metric_unit: string | null
          metric_value: number
          recorded_at: string
          tags: Json | null
        }
        ComputedFields: never
        Insert: {
          component: string
          environment?: string | null
          id?: string
          metric_name: string
          metric_unit?: string | null
          metric_value: number
          recorded_at?: string
          tags?: Json | null
        }
        Update: {
          component?: string
          environment?: string | null
          id?: string
          metric_name?: string
          metric_unit?: string | null
          metric_value?: number
          recorded_at?: string
          tags?: Json | null
        }
        Relationships: []
      }
      popular_test_enrichment_cache: {
        Row: {
          created_at: string
          description: string | null
          fetched_at: string
          image_url: string | null
          price: number | null
          provider_id: string
          test_id: string
          title: string | null
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          fetched_at?: string
          image_url?: string | null
          price?: number | null
          provider_id: string
          test_id: string
          title?: string | null
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          description?: string | null
          fetched_at?: string
          image_url?: string | null
          price?: number | null
          provider_id?: string
          test_id?: string
          title?: string | null
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      price_alert_preferences: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          last_alerted_at: string | null
          provider: string
          test_id: string
          threshold_percentage: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          last_alerted_at?: string | null
          provider: string
          test_id: string
          threshold_percentage?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          last_alerted_at?: string | null
          provider?: string
          test_id?: string
          threshold_percentage?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      price_history: {
        Row: {
          availability_changed: boolean | null
          change_percentage: number | null
          changed_at: string | null
          id: string
          new_price: number
          old_price: number | null
          provider: string
          test_id: string
        }
        ComputedFields: never
        Insert: {
          availability_changed?: boolean | null
          change_percentage?: number | null
          changed_at?: string | null
          id?: string
          new_price: number
          old_price?: number | null
          provider: string
          test_id: string
        }
        Update: {
          availability_changed?: boolean | null
          change_percentage?: number | null
          changed_at?: string | null
          id?: string
          new_price?: number
          old_price?: number | null
          provider?: string
          test_id?: string
        }
        Relationships: []
      }
      price_updates: {
        Row: {
          available: boolean
          id: string
          price: number
          provider: string
          test_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          available?: boolean
          id?: string
          price: number
          provider: string
          test_id: string
          updated_at?: string
        }
        Update: {
          available?: boolean
          id?: string
          price?: number
          provider?: string
          test_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      product_change_log: {
        Row: {
          change_type: string
          changed_by: string | null
          created_at: string
          id: string
          new_value: Json | null
          old_value: Json | null
          provider_id: string
          provider_test_id: string
          scrape_run_id: string | null
        }
        ComputedFields: never
        Insert: {
          change_type: string
          changed_by?: string | null
          created_at?: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          provider_id: string
          provider_test_id: string
          scrape_run_id?: string | null
        }
        Update: {
          change_type?: string
          changed_by?: string | null
          created_at?: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          provider_id?: string
          provider_test_id?: string
          scrape_run_id?: string | null
        }
        Relationships: []
      }
      product_popularity: {
        Row: {
          affiliate_click_count: number | null
          comparison_count: number | null
          computed_at: string
          conversion_rate: number | null
          id: string
          master_test_id: string | null
          period_start: string
          period_type: string
          provider_id: string
          provider_test_id: string
          purchase_count: number | null
          revenue_total: number | null
          save_count: number | null
          view_count: number | null
        }
        ComputedFields: never
        Insert: {
          affiliate_click_count?: number | null
          comparison_count?: number | null
          computed_at?: string
          conversion_rate?: number | null
          id?: string
          master_test_id?: string | null
          period_start: string
          period_type?: string
          provider_id: string
          provider_test_id: string
          purchase_count?: number | null
          revenue_total?: number | null
          save_count?: number | null
          view_count?: number | null
        }
        Update: {
          affiliate_click_count?: number | null
          comparison_count?: number | null
          computed_at?: string
          conversion_rate?: number | null
          id?: string
          master_test_id?: string | null
          period_start?: string
          period_type?: string
          provider_id?: string
          provider_test_id?: string
          purchase_count?: number | null
          revenue_total?: number | null
          save_count?: number | null
          view_count?: number | null
        }
        Relationships: []
      }
      product_scores: {
        Row: {
          ai_confidence_score: number | null
          biomarker_count: number | null
          completeness_score: number | null
          computed_at: string
          has_affiliate_link: boolean | null
          has_biomarkers: boolean | null
          has_description: boolean | null
          has_image: boolean | null
          has_price: boolean | null
          has_sample_type: boolean | null
          id: string
          last_scraped_at: string | null
          last_updated_at: string | null
          last_verified_at: string | null
          overall_score: number | null
          provider_id: string
          provider_test_id: string
          quality_score: number | null
          seo_score: number | null
        }
        ComputedFields: never
        Insert: {
          ai_confidence_score?: number | null
          biomarker_count?: number | null
          completeness_score?: number | null
          computed_at?: string
          has_affiliate_link?: boolean | null
          has_biomarkers?: boolean | null
          has_description?: boolean | null
          has_image?: boolean | null
          has_price?: boolean | null
          has_sample_type?: boolean | null
          id?: string
          last_scraped_at?: string | null
          last_updated_at?: string | null
          last_verified_at?: string | null
          overall_score?: never
          provider_id: string
          provider_test_id: string
          quality_score?: number | null
          seo_score?: number | null
        }
        Update: {
          ai_confidence_score?: number | null
          biomarker_count?: number | null
          completeness_score?: number | null
          computed_at?: string
          has_affiliate_link?: boolean | null
          has_biomarkers?: boolean | null
          has_description?: boolean | null
          has_image?: boolean | null
          has_price?: boolean | null
          has_sample_type?: boolean | null
          id?: string
          last_scraped_at?: string | null
          last_updated_at?: string | null
          last_verified_at?: string | null
          overall_score?: never
          provider_id?: string
          provider_test_id?: string
          quality_score?: number | null
          seo_score?: number | null
        }
        Relationships: []
      }
      protected_call_log: {
        Row: {
          caller_id: string | null
          created_at: string
          details: Json | null
          function_name: string
          id: string
          ip_address: string | null
          status: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          caller_id?: string | null
          created_at?: string
          details?: Json | null
          function_name: string
          id?: string
          ip_address?: string | null
          status: string
          user_agent?: string | null
        }
        Update: {
          caller_id?: string | null
          created_at?: string
          details?: Json | null
          function_name?: string
          id?: string
          ip_address?: string | null
          status?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      provider_accreditations: {
        Row: {
          checked_on: string | null
          covers_testing: boolean | null
          evidence_url: string | null
          holder_is_partner: boolean | null
          holder_name: string | null
          is_shown: boolean
          note: string | null
          provider_id: string
          reference: string | null
          register_url: string | null
          scheme: string
          scope_note: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          checked_on?: string | null
          covers_testing?: boolean | null
          evidence_url?: string | null
          holder_is_partner?: boolean | null
          holder_name?: string | null
          is_shown?: never
          note?: string | null
          provider_id: string
          reference?: string | null
          register_url?: string | null
          scheme: string
          scope_note?: string | null
          status: string
        }
        Update: {
          checked_on?: string | null
          covers_testing?: boolean | null
          evidence_url?: string | null
          holder_is_partner?: boolean | null
          holder_name?: string | null
          is_shown?: never
          note?: string | null
          provider_id?: string
          reference?: string | null
          register_url?: string | null
          scheme?: string
          scope_note?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_accreditations_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "provider_metadata"
            referencedColumns: ["slug"]
          },
        ]
      }
      provider_biomarker_products: {
        Row: {
          biomarker_name: string
          biomarker_slug: string
          category_ids: string[]
          created_at: string
          currency: string
          description: string | null
          display_name: string | null
          id: string
          image_url: string | null
          is_active: boolean
          metadata: NonNullable<Json>
          price: number | null
          provider_id: string
          provider_product_id: string | null
          sample_type: string | null
          scraped_at: string | null
          seo_description: string | null
          seo_title: string | null
          turnaround_days: number | null
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          biomarker_name: string
          biomarker_slug: string
          category_ids?: string[]
          created_at?: string
          currency?: string
          description?: string | null
          display_name?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          metadata?: NonNullable<Json>
          price?: number | null
          provider_id: string
          provider_product_id?: string | null
          sample_type?: string | null
          scraped_at?: string | null
          seo_description?: string | null
          seo_title?: string | null
          turnaround_days?: number | null
          updated_at?: string
          url?: string | null
        }
        Update: {
          biomarker_name?: string
          biomarker_slug?: string
          category_ids?: string[]
          created_at?: string
          currency?: string
          description?: string | null
          display_name?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          metadata?: NonNullable<Json>
          price?: number | null
          provider_id?: string
          provider_product_id?: string | null
          sample_type?: string | null
          scraped_at?: string | null
          seo_description?: string | null
          seo_title?: string | null
          turnaround_days?: number | null
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
      provider_blog_posts: {
        Row: {
          article_read_at: string | null
          category: string
          created_at: string
          excerpt: string
          id: string
          image_url: string | null
          last_seen_at: string
          provider_id: string
          provider_name: string
          published_at: string
          source_type: string
          source_url: string | null
          title: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          article_read_at?: string | null
          category?: string
          created_at?: string
          excerpt?: string
          id?: string
          image_url?: string | null
          last_seen_at?: string
          provider_id: string
          provider_name: string
          published_at: string
          source_type?: string
          source_url?: string | null
          title: string
          updated_at?: string
          url: string
        }
        Update: {
          article_read_at?: string | null
          category?: string
          created_at?: string
          excerpt?: string
          id?: string
          image_url?: string | null
          last_seen_at?: string
          provider_id?: string
          provider_name?: string
          published_at?: string
          source_type?: string
          source_url?: string | null
          title?: string
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      provider_catalogue_snapshots: {
        Row: {
          created_at: string
          id: string
          product_count: number | null
          products_added: Json | null
          products_removed: Json | null
          provider_id: string
          snapshot_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_count?: number | null
          products_added?: Json | null
          products_removed?: Json | null
          provider_id: string
          snapshot_date: string
        }
        Update: {
          created_at?: string
          id?: string
          product_count?: number | null
          products_added?: Json | null
          products_removed?: Json | null
          provider_id?: string
          snapshot_date?: string
        }
        Relationships: []
      }
      provider_collection_fee_rules: {
        Row: {
          fee_amount: number | null
          fee_type: string
          note: string | null
          provider_id: string
          route: string
          source_url: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          fee_amount?: number | null
          fee_type: string
          note?: string | null
          provider_id: string
          route: string
          source_url: string
          verified_at: string
        }
        Update: {
          fee_amount?: number | null
          fee_type?: string
          note?: string | null
          provider_id?: string
          route?: string
          source_url?: string
          verified_at?: string
        }
        Relationships: []
      }
      provider_image_audit: {
        Row: {
          category: string | null
          checked_at: string
          content_type: string | null
          http_status: number | null
          id: string
          image_url: string | null
          issue: string | null
          provider_id: string
          provider_test_id: string | null
          run_id: string
          status: string
          test_name: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          checked_at?: string
          content_type?: string | null
          http_status?: number | null
          id?: string
          image_url?: string | null
          issue?: string | null
          provider_id: string
          provider_test_id?: string | null
          run_id: string
          status: string
          test_name?: string | null
        }
        Update: {
          category?: string | null
          checked_at?: string
          content_type?: string | null
          http_status?: number | null
          id?: string
          image_url?: string | null
          issue?: string | null
          provider_id?: string
          provider_test_id?: string | null
          run_id?: string
          status?: string
          test_name?: string | null
        }
        Relationships: []
      }
      provider_metadata: {
        Row: {
          accreditations: string[] | null
          api_endpoint: string | null
          coverage_areas: string[] | null
          created_at: string | null
          id: string
          is_active: boolean | null
          last_scraped_at: string | null
          metadata: Json | null
          provider_name: string
          slug: string | null
          supported_methods: string[] | null
          updated_at: string | null
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          accreditations?: string[] | null
          api_endpoint?: string | null
          coverage_areas?: string[] | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          last_scraped_at?: string | null
          metadata?: Json | null
          provider_name: string
          slug?: string | null
          supported_methods?: string[] | null
          updated_at?: string | null
          website_url?: string | null
        }
        Update: {
          accreditations?: string[] | null
          api_endpoint?: string | null
          coverage_areas?: string[] | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          last_scraped_at?: string | null
          metadata?: Json | null
          provider_name?: string
          slug?: string | null
          supported_methods?: string[] | null
          updated_at?: string | null
          website_url?: string | null
        }
        Relationships: []
      }
      provider_metrics: {
        Row: {
          active_products: number | null
          affiliate_health: number | null
          avg_product_score: number | null
          broken_affiliate_links: number | null
          catalogue_completeness: number | null
          compliance_status: string | null
          computed_at: string
          consecutive_failures: number | null
          conversion_rate: number | null
          health_score: number | null
          id: string
          last_scrape_at: string | null
          last_scrape_success: boolean | null
          products_with_biomarkers: number | null
          products_with_image: number | null
          products_with_price: number | null
          provider_id: string
          scrape_reliability: number | null
          total_affiliate_clicks: number | null
          total_page_views: number | null
          total_products: number | null
          total_revenue: number | null
          trust_score: number | null
        }
        ComputedFields: never
        Insert: {
          active_products?: number | null
          affiliate_health?: number | null
          avg_product_score?: number | null
          broken_affiliate_links?: number | null
          catalogue_completeness?: number | null
          compliance_status?: string | null
          computed_at?: string
          consecutive_failures?: number | null
          conversion_rate?: number | null
          health_score?: number | null
          id?: string
          last_scrape_at?: string | null
          last_scrape_success?: boolean | null
          products_with_biomarkers?: number | null
          products_with_image?: number | null
          products_with_price?: number | null
          provider_id: string
          scrape_reliability?: number | null
          total_affiliate_clicks?: number | null
          total_page_views?: number | null
          total_products?: number | null
          total_revenue?: number | null
          trust_score?: number | null
        }
        Update: {
          active_products?: number | null
          affiliate_health?: number | null
          avg_product_score?: number | null
          broken_affiliate_links?: number | null
          catalogue_completeness?: number | null
          compliance_status?: string | null
          computed_at?: string
          consecutive_failures?: number | null
          conversion_rate?: number | null
          health_score?: number | null
          id?: string
          last_scrape_at?: string | null
          last_scrape_success?: boolean | null
          products_with_biomarkers?: number | null
          products_with_image?: number | null
          products_with_price?: number | null
          provider_id?: string
          scrape_reliability?: number | null
          total_affiliate_clicks?: number | null
          total_page_views?: number | null
          total_products?: number | null
          total_revenue?: number | null
          trust_score?: number | null
        }
        Relationships: []
      }
      provider_price_changes: {
        Row: {
          changed_at: string
          id: number
          new_price: number
          old_price: number
          provider_id: string
          provider_test_id: string
          test_name: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          id?: never
          new_price: number
          old_price: number
          provider_id: string
          provider_test_id: string
          test_name: string
        }
        Update: {
          changed_at?: string
          id?: never
          new_price?: number
          old_price?: number
          provider_id?: string
          provider_test_id?: string
          test_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_price_changes_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "provider_price_changes_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "api_v1_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_price_changes_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "biomarker_data_quality"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_price_changes_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_price_changes_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "comparison_test_groups"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_price_changes_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "provider_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_price_changes_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "provider_tests_needing_rescrape"
            referencedColumns: ["provider_test_id"]
          },
        ]
      }
      provider_ratings: {
        Row: {
          checked_at: string | null
          hidden_at: string | null
          hidden_reason: string | null
          is_provider_stated: boolean
          last_attempt_at: string | null
          last_error: string | null
          last_status: string | null
          listing_url: string | null
          provider_id: string
          rating: number | null
          review_count: number | null
          source: string | null
          source_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          hidden_at?: string | null
          hidden_reason?: string | null
          is_provider_stated?: boolean
          last_attempt_at?: string | null
          last_error?: string | null
          last_status?: string | null
          listing_url?: string | null
          provider_id: string
          rating?: number | null
          review_count?: number | null
          source?: string | null
          source_url?: string | null
          updated_at?: string
        }
        Update: {
          checked_at?: string | null
          hidden_at?: string | null
          hidden_reason?: string | null
          is_provider_stated?: boolean
          last_attempt_at?: string | null
          last_error?: string | null
          last_status?: string | null
          listing_url?: string | null
          provider_id?: string
          rating?: number | null
          review_count?: number | null
          source?: string | null
          source_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      provider_section_category_map: {
        Row: {
          canonical_category: string
          created_at: string
          id: string
          needs_review: boolean
          provider_id: string
          source_section: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          canonical_category: string
          created_at?: string
          id?: string
          needs_review?: boolean
          provider_id: string
          source_section: string
          updated_at?: string
        }
        Update: {
          canonical_category?: string
          created_at?: string
          id?: string
          needs_review?: boolean
          provider_id?: string
          source_section?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_section_category_map_page"
            columns: ["canonical_category"]
            isOneToOne: false
            referencedRelation: "category_pages"
            referencedColumns: ["slug"]
          },
        ]
      }
      provider_test_biomarkers: {
        Row: {
          biomarker_id: string | null
          created_at: string
          id: string
          match_method: string
          provider_test_id: string
          raw_label: string
        }
        ComputedFields: never
        Insert: {
          biomarker_id?: string | null
          created_at?: string
          id?: string
          match_method: string
          provider_test_id: string
          raw_label: string
        }
        Update: {
          biomarker_id?: string | null
          created_at?: string
          id?: string
          match_method?: string
          provider_test_id?: string
          raw_label?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_test_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarkers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_knowledge_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_library_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_terminology_coverage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_canonical"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "api_v1_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "biomarker_data_quality"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "comparison_test_groups"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "provider_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_biomarkers_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "provider_tests_needing_rescrape"
            referencedColumns: ["provider_test_id"]
          },
        ]
      }
      provider_test_exclusions: {
        Row: {
          created_at: string
          excluded_by: string
          name_key: string | null
          name_words: string[]
          product_path: string
          provider_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          excluded_by?: string
          name_key?: string | null
          name_words?: string[]
          product_path: string
          provider_id: string
          reason: string
        }
        Update: {
          created_at?: string
          excluded_by?: string
          name_key?: string | null
          name_words?: string[]
          product_path?: string
          provider_id?: string
          reason?: string
        }
        Relationships: []
      }
      provider_test_history: {
        Row: {
          biomarker_count: number | null
          biomarkers_list: Json | null
          collection_fee: number | null
          collection_method: string | null
          created_at: string
          gp_review_fee: number | null
          home_visit_fee: number | null
          id: string
          in_stock: boolean | null
          price: number | null
          provider_id: string
          provider_test_id: string | null
          raw_payload: Json | null
          sample_type: string | null
          scrape_run_id: string | null
          scrape_source_url: string | null
          snapshot_at: string
          test_name: string
          total_expected_cost: number | null
          trustpilot_rating: number | null
          trustpilot_review_count: number | null
          turnaround_days: number | null
          turnaround_hours: number | null
          turnaround_raw: string | null
          turnaround_unit: string | null
          was_price: number | null
        }
        ComputedFields: never
        Insert: {
          biomarker_count?: number | null
          biomarkers_list?: Json | null
          collection_fee?: number | null
          collection_method?: string | null
          created_at?: string
          gp_review_fee?: number | null
          home_visit_fee?: number | null
          id?: string
          in_stock?: boolean | null
          price?: number | null
          provider_id: string
          provider_test_id?: string | null
          raw_payload?: Json | null
          sample_type?: string | null
          scrape_run_id?: string | null
          scrape_source_url?: string | null
          snapshot_at?: string
          test_name: string
          total_expected_cost?: number | null
          trustpilot_rating?: number | null
          trustpilot_review_count?: number | null
          turnaround_days?: number | null
          turnaround_hours?: number | null
          turnaround_raw?: string | null
          turnaround_unit?: string | null
          was_price?: number | null
        }
        Update: {
          biomarker_count?: number | null
          biomarkers_list?: Json | null
          collection_fee?: number | null
          collection_method?: string | null
          created_at?: string
          gp_review_fee?: number | null
          home_visit_fee?: number | null
          id?: string
          in_stock?: boolean | null
          price?: number | null
          provider_id?: string
          provider_test_id?: string | null
          raw_payload?: Json | null
          sample_type?: string | null
          scrape_run_id?: string | null
          scrape_source_url?: string | null
          snapshot_at?: string
          test_name?: string
          total_expected_cost?: number | null
          trustpilot_rating?: number | null
          trustpilot_review_count?: number | null
          turnaround_days?: number | null
          turnaround_hours?: number | null
          turnaround_raw?: string | null
          turnaround_unit?: string | null
          was_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_test_history_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "provider_test_history_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "api_v1_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_history_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "biomarker_data_quality"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_history_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_history_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "comparison_test_groups"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_history_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "provider_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_history_provider_test_id_fkey"
            columns: ["provider_test_id"]
            isOneToOne: false
            referencedRelation: "provider_tests_needing_rescrape"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_history_scrape_run_id_fkey"
            columns: ["scrape_run_id"]
            isOneToOne: false
            referencedRelation: "scrape_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_test_mapping: {
        Row: {
          accreditations: string[] | null
          availability_status: string | null
          clinical_review_fee: number | null
          clinical_review_professional: string | null
          clinical_review_type: string | null
          clinical_review_verification: string | null
          collection_fee_amount: number | null
          collection_fee_type: string | null
          collection_fee_verification: string | null
          collection_method: string | null
          confirmed_test_id: string | null
          created_at: string
          current_price: number | null
          discount_percentage: number | null
          id: string
          last_scraped_at: string | null
          original_price: number | null
          policy_source_url: string | null
          provider_id: string
          provider_test_id: string
          provider_test_name: string
          provider_test_uuid: string | null
          provider_url: string | null
          sample_collection_method: string | null
          sample_type: string | null
          test_master_id: string
          turnaround_time_days: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accreditations?: string[] | null
          availability_status?: string | null
          clinical_review_fee?: number | null
          clinical_review_professional?: string | null
          clinical_review_type?: string | null
          clinical_review_verification?: string | null
          collection_fee_amount?: number | null
          collection_fee_type?: string | null
          collection_fee_verification?: string | null
          collection_method?: string | null
          confirmed_test_id?: string | null
          created_at?: string
          current_price?: number | null
          discount_percentage?: number | null
          id?: string
          last_scraped_at?: string | null
          original_price?: number | null
          policy_source_url?: string | null
          provider_id: string
          provider_test_id: string
          provider_test_name: string
          provider_test_uuid?: string | null
          provider_url?: string | null
          sample_collection_method?: string | null
          sample_type?: string | null
          test_master_id: string
          turnaround_time_days?: number | null
          updated_at?: string
        }
        Update: {
          accreditations?: string[] | null
          availability_status?: string | null
          clinical_review_fee?: number | null
          clinical_review_professional?: string | null
          clinical_review_type?: string | null
          clinical_review_verification?: string | null
          collection_fee_amount?: number | null
          collection_fee_type?: string | null
          collection_fee_verification?: string | null
          collection_method?: string | null
          confirmed_test_id?: string | null
          created_at?: string
          current_price?: number | null
          discount_percentage?: number | null
          id?: string
          last_scraped_at?: string | null
          original_price?: number | null
          policy_source_url?: string | null
          provider_id?: string
          provider_test_id?: string
          provider_test_name?: string
          provider_test_uuid?: string | null
          provider_url?: string | null
          sample_collection_method?: string | null
          sample_type?: string | null
          test_master_id?: string
          turnaround_time_days?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_test_mapping_provider_test_uuid_fkey"
            columns: ["provider_test_uuid"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "provider_test_mapping_provider_test_uuid_fkey"
            columns: ["provider_test_uuid"]
            isOneToOne: false
            referencedRelation: "api_v1_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_mapping_provider_test_uuid_fkey"
            columns: ["provider_test_uuid"]
            isOneToOne: false
            referencedRelation: "biomarker_data_quality"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_mapping_provider_test_uuid_fkey"
            columns: ["provider_test_uuid"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_mapping_provider_test_uuid_fkey"
            columns: ["provider_test_uuid"]
            isOneToOne: false
            referencedRelation: "comparison_test_groups"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_mapping_provider_test_uuid_fkey"
            columns: ["provider_test_uuid"]
            isOneToOne: false
            referencedRelation: "provider_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "provider_test_mapping_provider_test_uuid_fkey"
            columns: ["provider_test_uuid"]
            isOneToOne: false
            referencedRelation: "provider_tests_needing_rescrape"
            referencedColumns: ["provider_test_id"]
          },
          {
            foreignKeyName: "provider_test_mapping_test_master_id_fkey"
            columns: ["test_master_id"]
            isOneToOne: false
            referencedRelation: "tests_master"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_tests: {
        Row: {
          base_price: number | null
          biomarker_count: number | null
          biomarker_count_qualifier: string | null
          biomarkers_list: Json | null
          biomarkers_not_stated: boolean | null
          canonical_category: string | null
          category: string | null
          category_ids: string[]
          clinic_phlebotomy_cost: number | null
          clinic_visit_available: boolean | null
          clinical_review_fee: number | null
          clinical_review_professional: string | null
          clinical_review_type: string | null
          clinical_review_verification: string | null
          collection_fee: number | null
          collection_fee_amount: number | null
          collection_fee_type: string | null
          collection_fee_verification: string | null
          collection_method: string | null
          collection_options: Json | null
          conditions: Json | null
          created_at: string
          data_status: string | null
          description: string | null
          description_generated_at: string | null
          description_scraped: string | null
          description_source: string | null
          discount_percentage: number | null
          earlier_slugs: string[]
          field_completeness_score: number | null
          food_count: number | null
          gallery_image_urls: string[]
          gender_specific: string | null
          goals: string[] | null
          gp_consultation_cost: number | null
          gp_consultation_included: boolean | null
          gp_review_fee: number | null
          gp_review_included: boolean | null
          handle: string | null
          home_kit_available: boolean | null
          home_phlebotomy_cost: number | null
          home_phlebotomy_option: boolean | null
          home_visit_fee: number | null
          id: string
          image_is_stock: boolean
          image_url: string | null
          in_stock: boolean | null
          is_active: boolean
          is_addon: boolean | null
          is_popular: boolean | null
          lab_cqc_regulated: boolean | null
          lab_iso15189: boolean | null
          lab_ukas_accredited: boolean | null
          last_validated_at: string | null
          location_options: Json | null
          measurement_type: string
          original_price: number | null
          phlebotomy_cost: number | null
          phlebotomy_included: boolean | null
          policy_source_url: string | null
          popularity_rank: number | null
          preparation_notes: string | null
          price: number | null
          price_not_stated: boolean | null
          provider_id: string
          provider_test_id: string | null
          purchase_notes: string | null
          sample_type: string | null
          scrape_source_url: string | null
          scraped_at: string
          sku: string | null
          source_section: string | null
          source_section_label: string | null
          sub_goals: string[] | null
          symptoms: Json | null
          test_limitations: string | null
          test_name: string
          test_type: string | null
          total_expected_cost: number | null
          trustpilot_last_checked: string | null
          trustpilot_rating: number | null
          trustpilot_review_count: number | null
          turnaround_days: number | null
          turnaround_days_text: string | null
          turnaround_hours: number | null
          turnaround_not_stated: boolean | null
          turnaround_raw: string | null
          turnaround_unit: string | null
          updated_at: string
          url: string | null
          url_verified: boolean | null
          url_verified_at: string | null
          was_price: number | null
          what_is_tested: string | null
          who_should_test: string | null
        }
        ComputedFields: never
        Insert: {
          base_price?: number | null
          biomarker_count?: number | null
          biomarker_count_qualifier?: string | null
          biomarkers_list?: Json | null
          biomarkers_not_stated?: boolean | null
          canonical_category?: string | null
          category?: string | null
          category_ids?: string[]
          clinic_phlebotomy_cost?: number | null
          clinic_visit_available?: boolean | null
          clinical_review_fee?: number | null
          clinical_review_professional?: string | null
          clinical_review_type?: string | null
          clinical_review_verification?: string | null
          collection_fee?: number | null
          collection_fee_amount?: number | null
          collection_fee_type?: string | null
          collection_fee_verification?: string | null
          collection_method?: string | null
          collection_options?: Json | null
          conditions?: Json | null
          created_at?: string
          data_status?: string | null
          description?: string | null
          description_generated_at?: string | null
          description_scraped?: string | null
          description_source?: string | null
          discount_percentage?: number | null
          earlier_slugs?: string[]
          field_completeness_score?: number | null
          food_count?: number | null
          gallery_image_urls?: string[]
          gender_specific?: string | null
          goals?: string[] | null
          gp_consultation_cost?: number | null
          gp_consultation_included?: boolean | null
          gp_review_fee?: number | null
          gp_review_included?: boolean | null
          handle?: string | null
          home_kit_available?: boolean | null
          home_phlebotomy_cost?: number | null
          home_phlebotomy_option?: boolean | null
          home_visit_fee?: number | null
          id?: string
          image_is_stock?: boolean
          image_url?: string | null
          in_stock?: boolean | null
          is_active?: boolean
          is_addon?: boolean | null
          is_popular?: boolean | null
          lab_cqc_regulated?: boolean | null
          lab_iso15189?: boolean | null
          lab_ukas_accredited?: boolean | null
          last_validated_at?: string | null
          location_options?: Json | null
          measurement_type?: string
          original_price?: number | null
          phlebotomy_cost?: number | null
          phlebotomy_included?: boolean | null
          policy_source_url?: string | null
          popularity_rank?: number | null
          preparation_notes?: string | null
          price?: number | null
          price_not_stated?: boolean | null
          provider_id: string
          provider_test_id?: string | null
          purchase_notes?: string | null
          sample_type?: string | null
          scrape_source_url?: string | null
          scraped_at?: string
          sku?: string | null
          source_section?: string | null
          source_section_label?: string | null
          sub_goals?: string[] | null
          symptoms?: Json | null
          test_limitations?: string | null
          test_name: string
          test_type?: string | null
          total_expected_cost?: number | null
          trustpilot_last_checked?: string | null
          trustpilot_rating?: number | null
          trustpilot_review_count?: number | null
          turnaround_days?: number | null
          turnaround_days_text?: string | null
          turnaround_hours?: number | null
          turnaround_not_stated?: boolean | null
          turnaround_raw?: string | null
          turnaround_unit?: string | null
          updated_at?: string
          url?: string | null
          url_verified?: boolean | null
          url_verified_at?: string | null
          was_price?: number | null
          what_is_tested?: string | null
          who_should_test?: string | null
        }
        Update: {
          base_price?: number | null
          biomarker_count?: number | null
          biomarker_count_qualifier?: string | null
          biomarkers_list?: Json | null
          biomarkers_not_stated?: boolean | null
          canonical_category?: string | null
          category?: string | null
          category_ids?: string[]
          clinic_phlebotomy_cost?: number | null
          clinic_visit_available?: boolean | null
          clinical_review_fee?: number | null
          clinical_review_professional?: string | null
          clinical_review_type?: string | null
          clinical_review_verification?: string | null
          collection_fee?: number | null
          collection_fee_amount?: number | null
          collection_fee_type?: string | null
          collection_fee_verification?: string | null
          collection_method?: string | null
          collection_options?: Json | null
          conditions?: Json | null
          created_at?: string
          data_status?: string | null
          description?: string | null
          description_generated_at?: string | null
          description_scraped?: string | null
          description_source?: string | null
          discount_percentage?: number | null
          earlier_slugs?: string[]
          field_completeness_score?: number | null
          food_count?: number | null
          gallery_image_urls?: string[]
          gender_specific?: string | null
          goals?: string[] | null
          gp_consultation_cost?: number | null
          gp_consultation_included?: boolean | null
          gp_review_fee?: number | null
          gp_review_included?: boolean | null
          handle?: string | null
          home_kit_available?: boolean | null
          home_phlebotomy_cost?: number | null
          home_phlebotomy_option?: boolean | null
          home_visit_fee?: number | null
          id?: string
          image_is_stock?: boolean
          image_url?: string | null
          in_stock?: boolean | null
          is_active?: boolean
          is_addon?: boolean | null
          is_popular?: boolean | null
          lab_cqc_regulated?: boolean | null
          lab_iso15189?: boolean | null
          lab_ukas_accredited?: boolean | null
          last_validated_at?: string | null
          location_options?: Json | null
          measurement_type?: string
          original_price?: number | null
          phlebotomy_cost?: number | null
          phlebotomy_included?: boolean | null
          policy_source_url?: string | null
          popularity_rank?: number | null
          preparation_notes?: string | null
          price?: number | null
          price_not_stated?: boolean | null
          provider_id?: string
          provider_test_id?: string | null
          purchase_notes?: string | null
          sample_type?: string | null
          scrape_source_url?: string | null
          scraped_at?: string
          sku?: string | null
          source_section?: string | null
          source_section_label?: string | null
          sub_goals?: string[] | null
          symptoms?: Json | null
          test_limitations?: string | null
          test_name?: string
          test_type?: string | null
          total_expected_cost?: number | null
          trustpilot_last_checked?: string | null
          trustpilot_rating?: number | null
          trustpilot_review_count?: number | null
          turnaround_days?: number | null
          turnaround_days_text?: string | null
          turnaround_hours?: number | null
          turnaround_not_stated?: boolean | null
          turnaround_raw?: string | null
          turnaround_unit?: string | null
          updated_at?: string
          url?: string | null
          url_verified?: boolean | null
          url_verified_at?: string | null
          was_price?: number | null
          what_is_tested?: string | null
          who_should_test?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_tests_category_page"
            columns: ["canonical_category"]
            isOneToOne: false
            referencedRelation: "category_pages"
            referencedColumns: ["slug"]
          },
        ]
      }
      recommendation_history: {
        Row: {
          completed_at: string | null
          consent_given: boolean
          created_at: string | null
          data_retention_expiry: string | null
          final_recommendations: NonNullable<Json>
          id: string
          input_summary: string
          matched_biomarker_names: string[] | null
          matched_biomarkers: string[] | null
          processing_time_ms: number | null
          request_method: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          consent_given?: boolean
          created_at?: string | null
          data_retention_expiry?: string | null
          final_recommendations?: NonNullable<Json>
          id?: string
          input_summary: string
          matched_biomarker_names?: string[] | null
          matched_biomarkers?: string[] | null
          processing_time_ms?: number | null
          request_method?: string | null
          status?: string
          user_id?: string
        }
        Update: {
          completed_at?: string | null
          consent_given?: boolean
          created_at?: string | null
          data_retention_expiry?: string | null
          final_recommendations?: NonNullable<Json>
          id?: string
          input_summary?: string
          matched_biomarker_names?: string[] | null
          matched_biomarkers?: string[] | null
          processing_time_ms?: number | null
          request_method?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      reference_range_contexts: {
        Row: {
          biomarker_id: string | null
          clinical_reference_range_id: string | null
          created_at: string
          cycle_day_max: number | null
          cycle_day_min: number | null
          cycle_phase: Database["public"]["Enums"]["hi_cycle_phase"] | null
          effective_from: string | null
          evidence_source: string | null
          governance_status: string
          hormone_medication_context: string | null
          id: string
          is_active: boolean
          jurisdiction: string
          max_value: number | null
          menstrual_status:
            | Database["public"]["Enums"]["hi_menstrual_status"]
            | null
          min_value: number | null
          review_due: string | null
          unit: string | null
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          biomarker_id?: string | null
          clinical_reference_range_id?: string | null
          created_at?: string
          cycle_day_max?: number | null
          cycle_day_min?: number | null
          cycle_phase?: Database["public"]["Enums"]["hi_cycle_phase"] | null
          effective_from?: string | null
          evidence_source?: string | null
          governance_status?: string
          hormone_medication_context?: string | null
          id?: string
          is_active?: boolean
          jurisdiction?: string
          max_value?: number | null
          menstrual_status?:
            | Database["public"]["Enums"]["hi_menstrual_status"]
            | null
          min_value?: number | null
          review_due?: string | null
          unit?: string | null
          updated_at?: string
          version?: number
        }
        Update: {
          biomarker_id?: string | null
          clinical_reference_range_id?: string | null
          created_at?: string
          cycle_day_max?: number | null
          cycle_day_min?: number | null
          cycle_phase?: Database["public"]["Enums"]["hi_cycle_phase"] | null
          effective_from?: string | null
          evidence_source?: string | null
          governance_status?: string
          hormone_medication_context?: string | null
          id?: string
          is_active?: boolean
          jurisdiction?: string
          max_value?: number | null
          menstrual_status?:
            | Database["public"]["Enums"]["hi_menstrual_status"]
            | null
          min_value?: number | null
          review_due?: string | null
          unit?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "reference_range_contexts_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarker_offers"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "reference_range_contexts_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "api_v1_biomarkers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reference_range_contexts_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reference_range_contexts_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_knowledge_hub"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reference_range_contexts_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_library_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reference_range_contexts_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_provider_comparison"
            referencedColumns: ["biomarker_id"]
          },
          {
            foreignKeyName: "reference_range_contexts_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarker_terminology_coverage"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reference_range_contexts_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_canonical"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reference_range_contexts_biomarker_id_fkey"
            columns: ["biomarker_id"]
            isOneToOne: false
            referencedRelation: "biomarkers_library"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reference_range_contexts_clinical_reference_range_id_fkey"
            columns: ["clinical_reference_range_id"]
            isOneToOne: false
            referencedRelation: "clinical_reference_ranges"
            referencedColumns: ["id"]
          },
        ]
      }
      result_release_events: {
        Row: {
          actor_kind: string
          actor_user_id: string | null
          diagnostic_report_id: string
          from_status: Database["public"]["Enums"]["hi_report_status"] | null
          id: string
          occurred_at: string
          policy_applied:
            | Database["public"]["Enums"]["hi_release_policy"]
            | null
          reason: string | null
          to_status: Database["public"]["Enums"]["hi_report_status"]
        }
        ComputedFields: never
        Insert: {
          actor_kind?: string
          actor_user_id?: string | null
          diagnostic_report_id: string
          from_status?: Database["public"]["Enums"]["hi_report_status"] | null
          id?: string
          occurred_at?: string
          policy_applied?:
            | Database["public"]["Enums"]["hi_release_policy"]
            | null
          reason?: string | null
          to_status: Database["public"]["Enums"]["hi_report_status"]
        }
        Update: {
          actor_kind?: string
          actor_user_id?: string | null
          diagnostic_report_id?: string
          from_status?: Database["public"]["Enums"]["hi_report_status"] | null
          id?: string
          occurred_at?: string
          policy_applied?:
            | Database["public"]["Enums"]["hi_release_policy"]
            | null
          reason?: string | null
          to_status?: Database["public"]["Enums"]["hi_report_status"]
        }
        Relationships: [
          {
            foreignKeyName: "result_release_events_diagnostic_report_id_fkey"
            columns: ["diagnostic_report_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      revenue_events: {
        Row: {
          affiliate_network: string | null
          amount: number
          anonymous_id: string | null
          attribution_window_days: number | null
          click_id: string | null
          commission_amount: number | null
          commission_rate: number | null
          confirmed: boolean | null
          confirmed_at: string | null
          created_at: string
          currency: string | null
          id: string
          order_reference: string | null
          provider_id: string
          provider_test_id: string | null
          session_id: string | null
          source: string
          test_name: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          affiliate_network?: string | null
          amount: number
          anonymous_id?: string | null
          attribution_window_days?: number | null
          click_id?: string | null
          commission_amount?: number | null
          commission_rate?: number | null
          confirmed?: boolean | null
          confirmed_at?: string | null
          created_at?: string
          currency?: string | null
          id?: string
          order_reference?: string | null
          provider_id: string
          provider_test_id?: string | null
          session_id?: string | null
          source?: string
          test_name?: string | null
          user_id?: string | null
        }
        Update: {
          affiliate_network?: string | null
          amount?: number
          anonymous_id?: string | null
          attribution_window_days?: number | null
          click_id?: string | null
          commission_amount?: number | null
          commission_rate?: number | null
          confirmed?: boolean | null
          confirmed_at?: string | null
          created_at?: string
          currency?: string | null
          id?: string
          order_reference?: string | null
          provider_id?: string
          provider_test_id?: string | null
          session_id?: string | null
          source?: string
          test_name?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      role_audit_log: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: string
          metadata: Json | null
          role: Database["public"]["Enums"]["app_role"]
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          role: Database["public"]["Enums"]["app_role"]
          target_user_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          role?: Database["public"]["Enums"]["app_role"]
          target_user_id?: string
        }
        Relationships: []
      }
      saved_comparisons: {
        Row: {
          category: string | null
          comparison_name: string
          created_at: string | null
          id: string
          notes: string | null
          test_ids: string[]
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          comparison_name: string
          created_at?: string | null
          id?: string
          notes?: string | null
          test_ids: string[]
          updated_at?: string | null
          user_id: string
        }
        Update: {
          category?: string | null
          comparison_name?: string
          created_at?: string | null
          id?: string
          notes?: string | null
          test_ids?: string[]
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      saved_providers: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          provider_id: string
          provider_name: string
          provider_website: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          provider_id: string
          provider_name: string
          provider_website?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          provider_id?: string
          provider_name?: string
          provider_website?: string | null
          user_id?: string
        }
        Relationships: []
      }
      scrape_change_events: {
        Row: {
          change_type: string
          created_at: string
          field_name: string | null
          id: string
          new_value: Json | null
          old_value: Json | null
          provider_id: string
          provider_test_id: string | null
          scrape_operation_id: string | null
          scrape_run_id: string | null
          severity: string | null
          test_name: string | null
        }
        ComputedFields: never
        Insert: {
          change_type: string
          created_at?: string
          field_name?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          provider_id: string
          provider_test_id?: string | null
          scrape_operation_id?: string | null
          scrape_run_id?: string | null
          severity?: string | null
          test_name?: string | null
        }
        Update: {
          change_type?: string
          created_at?: string
          field_name?: string | null
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          provider_id?: string
          provider_test_id?: string | null
          scrape_operation_id?: string | null
          scrape_run_id?: string | null
          severity?: string | null
          test_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "scrape_change_events_run_fk"
            columns: ["scrape_run_id"]
            isOneToOne: false
            referencedRelation: "scrape_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scrape_change_events_scrape_operation_id_fkey"
            columns: ["scrape_operation_id"]
            isOneToOne: false
            referencedRelation: "scrape_operations"
            referencedColumns: ["id"]
          },
        ]
      }
      scrape_operations: {
        Row: {
          affiliate_failures: number | null
          api_failures: number | null
          biomarker_changes: number | null
          bytes_transferred: number | null
          completed_at: string | null
          created_at: string
          description_changes: number | null
          duration_ms: number | null
          error_details: Json | null
          error_message: string | null
          function_name: string
          id: string
          image_changes: number | null
          metadata: Json | null
          price_changes: number | null
          products_added: number | null
          products_found: number | null
          products_removed: number | null
          products_unchanged: number | null
          products_updated: number | null
          provider_id: string
          queued_at: string | null
          request_count: number | null
          retry_count: number | null
          run_id: string
          started_at: string | null
          status: string
          triggered_by: string | null
          triggered_by_user_id: string | null
          warning_count: number | null
        }
        ComputedFields: never
        Insert: {
          affiliate_failures?: number | null
          api_failures?: number | null
          biomarker_changes?: number | null
          bytes_transferred?: number | null
          completed_at?: string | null
          created_at?: string
          description_changes?: number | null
          duration_ms?: number | null
          error_details?: Json | null
          error_message?: string | null
          function_name: string
          id?: string
          image_changes?: number | null
          metadata?: Json | null
          price_changes?: number | null
          products_added?: number | null
          products_found?: number | null
          products_removed?: number | null
          products_unchanged?: number | null
          products_updated?: number | null
          provider_id: string
          queued_at?: string | null
          request_count?: number | null
          retry_count?: number | null
          run_id?: string
          started_at?: string | null
          status?: string
          triggered_by?: string | null
          triggered_by_user_id?: string | null
          warning_count?: number | null
        }
        Update: {
          affiliate_failures?: number | null
          api_failures?: number | null
          biomarker_changes?: number | null
          bytes_transferred?: number | null
          completed_at?: string | null
          created_at?: string
          description_changes?: number | null
          duration_ms?: number | null
          error_details?: Json | null
          error_message?: string | null
          function_name?: string
          id?: string
          image_changes?: number | null
          metadata?: Json | null
          price_changes?: number | null
          products_added?: number | null
          products_found?: number | null
          products_removed?: number | null
          products_unchanged?: number | null
          products_updated?: number | null
          provider_id?: string
          queued_at?: string | null
          request_count?: number | null
          retry_count?: number | null
          run_id?: string
          started_at?: string | null
          status?: string
          triggered_by?: string | null
          triggered_by_user_id?: string | null
          warning_count?: number | null
        }
        Relationships: []
      }
      scrape_run_log: {
        Row: {
          completed_at: string | null
          details: Json | null
          id: string
          mappings_upserted: number | null
          providers_run: number | null
          started_at: string
          status: string
          tests_promoted: number | null
          tests_scraped: number | null
          trigger_source: string | null
          verification_failures: number | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          details?: Json | null
          id?: string
          mappings_upserted?: number | null
          providers_run?: number | null
          started_at?: string
          status?: string
          tests_promoted?: number | null
          tests_scraped?: number | null
          trigger_source?: string | null
          verification_failures?: number | null
        }
        Update: {
          completed_at?: string | null
          details?: Json | null
          id?: string
          mappings_upserted?: number | null
          providers_run?: number | null
          started_at?: string
          status?: string
          tests_promoted?: number | null
          tests_scraped?: number | null
          trigger_source?: string | null
          verification_failures?: number | null
        }
        Relationships: []
      }
      scrape_runs: {
        Row: {
          created_at: string
          errors: NonNullable<Json>
          fields_not_stated: number
          fields_populated: number
          finished_at: string | null
          id: string
          metadata: NonNullable<Json>
          provider_id: string
          scraper_function: string | null
          started_at: string
          status: string
          tests_deactivated: number
          tests_new: number
          tests_seen: number
          tests_unchanged: number
          tests_updated: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          errors?: NonNullable<Json>
          fields_not_stated?: number
          fields_populated?: number
          finished_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          provider_id: string
          scraper_function?: string | null
          started_at?: string
          status?: string
          tests_deactivated?: number
          tests_new?: number
          tests_seen?: number
          tests_unchanged?: number
          tests_updated?: number
        }
        Update: {
          created_at?: string
          errors?: NonNullable<Json>
          fields_not_stated?: number
          fields_populated?: number
          finished_at?: string | null
          id?: string
          metadata?: NonNullable<Json>
          provider_id?: string
          scraper_function?: string | null
          started_at?: string
          status?: string
          tests_deactivated?: number
          tests_new?: number
          tests_seen?: number
          tests_unchanged?: number
          tests_updated?: number
        }
        Relationships: []
      }
      scraper_alerts: {
        Row: {
          acknowledged: boolean
          acknowledged_at: string | null
          acknowledged_by: string | null
          alert_type: string
          created_at: string
          current_count: number | null
          expected_min: number | null
          id: string
          message: string
          previous_count: number | null
          provider_id: string
          severity: string
        }
        ComputedFields: never
        Insert: {
          acknowledged?: boolean
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_type: string
          created_at?: string
          current_count?: number | null
          expected_min?: number | null
          id?: string
          message: string
          previous_count?: number | null
          provider_id: string
          severity?: string
        }
        Update: {
          acknowledged?: boolean
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_type?: string
          created_at?: string
          current_count?: number | null
          expected_min?: number | null
          id?: string
          message?: string
          previous_count?: number | null
          provider_id?: string
          severity?: string
        }
        Relationships: []
      }
      scraping_jobs: {
        Row: {
          created_at: string
          error_message: string | null
          expected_min_tests: number | null
          id: string
          last_scraped: string | null
          last_test_count: number | null
          next_scrape: string | null
          provider_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          expected_min_tests?: number | null
          id?: string
          last_scraped?: string | null
          last_test_count?: number | null
          next_scrape?: string | null
          provider_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          expected_min_tests?: number | null
          id?: string
          last_scraped?: string | null
          last_test_count?: number | null
          next_scrape?: string | null
          provider_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      security_alert_recipients: {
        Row: {
          alert_types: string[]
          created_at: string
          email: string
          enabled: boolean
          id: string
          label: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alert_types?: string[]
          created_at?: string
          email: string
          enabled?: boolean
          id?: string
          label?: string | null
          updated_at?: string
        }
        Update: {
          alert_types?: string[]
          created_at?: string
          email?: string
          enabled?: boolean
          id?: string
          label?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      security_scan_snapshots: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          added_findings: NonNullable<Json>
          created_at: string
          error_count: number
          findings: NonNullable<Json>
          has_diff: boolean
          id: string
          modified_findings: NonNullable<Json>
          removed_findings: NonNullable<Json>
          scanned_at: string
          total_findings: number
          warn_count: number
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          added_findings?: NonNullable<Json>
          created_at?: string
          error_count?: number
          findings?: NonNullable<Json>
          has_diff?: boolean
          id?: string
          modified_findings?: NonNullable<Json>
          removed_findings?: NonNullable<Json>
          scanned_at?: string
          total_findings?: number
          warn_count?: number
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          added_findings?: NonNullable<Json>
          created_at?: string
          error_count?: number
          findings?: NonNullable<Json>
          has_diff?: boolean
          id?: string
          modified_findings?: NonNullable<Json>
          removed_findings?: NonNullable<Json>
          scanned_at?: string
          total_findings?: number
          warn_count?: number
        }
        Relationships: []
      }
      seo_crawl_issues: {
        Row: {
          description: string | null
          first_seen_at: string
          id: string
          is_resolved: boolean | null
          issue_type: string
          last_seen_at: string
          page_url: string
          related_url: string | null
          resolved_at: string | null
          severity: string | null
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          first_seen_at?: string
          id?: string
          is_resolved?: boolean | null
          issue_type: string
          last_seen_at?: string
          page_url: string
          related_url?: string | null
          resolved_at?: string | null
          severity?: string | null
        }
        Update: {
          description?: string | null
          first_seen_at?: string
          id?: string
          is_resolved?: boolean | null
          issue_type?: string
          last_seen_at?: string
          page_url?: string
          related_url?: string | null
          resolved_at?: string | null
          severity?: string | null
        }
        Relationships: []
      }
      seo_keyword_rankings: {
        Row: {
          clicks: number | null
          ctr: number | null
          id: string
          impressions: number | null
          keyword: string
          measured_at: string
          page_url: string
          position: number | null
          search_volume: number | null
          source: string | null
        }
        ComputedFields: never
        Insert: {
          clicks?: number | null
          ctr?: number | null
          id?: string
          impressions?: number | null
          keyword: string
          measured_at?: string
          page_url: string
          position?: number | null
          search_volume?: number | null
          source?: string | null
        }
        Update: {
          clicks?: number | null
          ctr?: number | null
          id?: string
          impressions?: number | null
          keyword?: string
          measured_at?: string
          page_url?: string
          position?: number | null
          search_volume?: number | null
          source?: string | null
        }
        Relationships: []
      }
      seo_page_metrics: {
        Row: {
          broken_link_count: number | null
          canonical_url: string | null
          cls_score: number | null
          crawled_at: string
          external_link_count: number | null
          fcp_ms: number | null
          fid_ms: number | null
          h1: string | null
          has_og_tags: boolean | null
          has_twitter_card: boolean | null
          http_status: number | null
          id: string
          image_count: number | null
          images_missing_alt: number | null
          internal_link_count: number | null
          is_canonical: boolean | null
          is_indexed: boolean | null
          lcp_ms: number | null
          meta_description: string | null
          page_path: string
          page_type: string | null
          page_url: string
          performance_score: number | null
          schema_types: string[] | null
          schema_valid: boolean | null
          seo_score: number | null
          title: string | null
          ttfb_ms: number | null
          word_count: number | null
        }
        ComputedFields: never
        Insert: {
          broken_link_count?: number | null
          canonical_url?: string | null
          cls_score?: number | null
          crawled_at?: string
          external_link_count?: number | null
          fcp_ms?: number | null
          fid_ms?: number | null
          h1?: string | null
          has_og_tags?: boolean | null
          has_twitter_card?: boolean | null
          http_status?: number | null
          id?: string
          image_count?: number | null
          images_missing_alt?: number | null
          internal_link_count?: number | null
          is_canonical?: boolean | null
          is_indexed?: boolean | null
          lcp_ms?: number | null
          meta_description?: string | null
          page_path: string
          page_type?: string | null
          page_url: string
          performance_score?: number | null
          schema_types?: string[] | null
          schema_valid?: boolean | null
          seo_score?: number | null
          title?: string | null
          ttfb_ms?: number | null
          word_count?: number | null
        }
        Update: {
          broken_link_count?: number | null
          canonical_url?: string | null
          cls_score?: number | null
          crawled_at?: string
          external_link_count?: number | null
          fcp_ms?: number | null
          fid_ms?: number | null
          h1?: string | null
          has_og_tags?: boolean | null
          has_twitter_card?: boolean | null
          http_status?: number | null
          id?: string
          image_count?: number | null
          images_missing_alt?: number | null
          internal_link_count?: number | null
          is_canonical?: boolean | null
          is_indexed?: boolean | null
          lcp_ms?: number | null
          meta_description?: string | null
          page_path?: string
          page_type?: string | null
          page_url?: string
          performance_score?: number | null
          schema_types?: string[] | null
          schema_valid?: boolean | null
          seo_score?: number | null
          title?: string | null
          ttfb_ms?: number | null
          word_count?: number | null
        }
        Relationships: []
      }
      siem_export_cursor: {
        Row: {
          last_batch_size: number | null
          last_error: string | null
          last_exported_at: string
          last_exported_id: string | null
          last_run_at: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          last_batch_size?: number | null
          last_error?: string | null
          last_exported_at?: string
          last_exported_id?: string | null
          last_run_at?: string | null
          source: string
        }
        Update: {
          last_batch_size?: number | null
          last_error?: string | null
          last_exported_at?: string
          last_exported_id?: string | null
          last_run_at?: string | null
          source?: string
        }
        Relationships: []
      }
      soc_incident_events: {
        Row: {
          actor_id: string | null
          created_at: string
          detail: NonNullable<Json>
          event_type: string
          id: string
          incident_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          event_type: string
          id?: string
          incident_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          event_type?: string
          id?: string
          incident_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "soc_incident_events_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "soc_incidents"
            referencedColumns: ["id"]
          },
        ]
      }
      soc_incidents: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          assignee_id: string | null
          cluster_key: string
          created_at: string
          entity: string | null
          first_seen_at: string
          id: string
          last_seen_at: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          sample_signal_ids: string[]
          severity: string
          signal_count: number
          source: string
          status: string
          summary: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          assignee_id?: string | null
          cluster_key: string
          created_at?: string
          entity?: string | null
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sample_signal_ids?: string[]
          severity?: string
          signal_count?: number
          source: string
          status?: string
          summary?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          assignee_id?: string | null
          cluster_key?: string
          created_at?: string
          entity?: string | null
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sample_signal_ids?: string[]
          severity?: string
          signal_count?: number
          source?: string
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      source_documents: {
        Row: {
          byte_size: number | null
          checksum_sha256: string | null
          clinical_patient_upload_id: string | null
          created_at: string
          health_profile_id: string
          id: string
          mime_type: string | null
          original_filename: string | null
          page_count: number | null
          retained_until: string | null
          storage_bucket: string
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          byte_size?: number | null
          checksum_sha256?: string | null
          clinical_patient_upload_id?: string | null
          created_at?: string
          health_profile_id: string
          id?: string
          mime_type?: string | null
          original_filename?: string | null
          page_count?: number | null
          retained_until?: string | null
          storage_bucket?: string
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          byte_size?: number | null
          checksum_sha256?: string | null
          clinical_patient_upload_id?: string | null
          created_at?: string
          health_profile_id?: string
          id?: string
          mime_type?: string | null
          original_filename?: string | null
          page_count?: number | null
          retained_until?: string | null
          storage_bucket?: string
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "source_documents_clinical_patient_upload_id_fkey"
            columns: ["clinical_patient_upload_id"]
            isOneToOne: false
            referencedRelation: "clinical_patient_uploads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_documents_health_profile_id_fkey"
            columns: ["health_profile_id"]
            isOneToOne: false
            referencedRelation: "health_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      specimens: {
        Row: {
          collected_at: string | null
          collection_method: string | null
          created_at: string
          diagnostic_report_id: string
          fasting: boolean | null
          id: string
          received_at: string | null
          specimen_type: string | null
        }
        ComputedFields: never
        Insert: {
          collected_at?: string | null
          collection_method?: string | null
          created_at?: string
          diagnostic_report_id: string
          fasting?: boolean | null
          id?: string
          received_at?: string | null
          specimen_type?: string | null
        }
        Update: {
          collected_at?: string | null
          collection_method?: string | null
          created_at?: string
          diagnostic_report_id?: string
          fasting?: boolean | null
          id?: string
          received_at?: string | null
          specimen_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "specimens_diagnostic_report_id_fkey"
            columns: ["diagnostic_report_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_heartbeat: {
        Row: {
          created_at: string | null
          error_message: string | null
          id: string
          last_sync_at: string | null
          metadata: Json | null
          records_processed: number | null
          service_name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          error_message?: string | null
          id?: string
          last_sync_at?: string | null
          metadata?: Json | null
          records_processed?: number | null
          service_name: string
          status?: string
        }
        Update: {
          created_at?: string | null
          error_message?: string | null
          id?: string
          last_sync_at?: string | null
          metadata?: Json | null
          records_processed?: number | null
          service_name?: string
          status?: string
        }
        Relationships: []
      }
      system_health_probes: {
        Row: {
          probe_id: string
          request_id: number
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          probe_id: string
          request_id: number
          requested_at?: string
        }
        Update: {
          probe_id?: string
          request_id?: number
          requested_at?: string
        }
        Relationships: []
      }
      system_health_state: {
        Row: {
          alert_count: number
          check_id: string
          consecutive_failures: number
          detail: string | null
          failing_since: string | null
          label: string
          last_alerted_at: string | null
          last_checked_at: string | null
          last_run_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          alert_count?: number
          check_id: string
          consecutive_failures?: number
          detail?: string | null
          failing_since?: string | null
          label: string
          last_alerted_at?: string | null
          last_checked_at?: string | null
          last_run_at?: string | null
          status?: string
        }
        Update: {
          alert_count?: number
          check_id?: string
          consecutive_failures?: number
          detail?: string | null
          failing_since?: string | null
          label?: string
          last_alerted_at?: string | null
          last_checked_at?: string | null
          last_run_at?: string | null
          status?: string
        }
        Relationships: []
      }
      test_categories: {
        Row: {
          created_at: string
          description: string | null
          display_order: number | null
          id: string
          last_price_update: string | null
          name: string
          parent_id: string | null
          price_check_frequency_hours: number | null
          provider_id: string
          realtime_enabled: boolean | null
          slug: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          last_price_update?: string | null
          name: string
          parent_id?: string | null
          price_check_frequency_hours?: number | null
          provider_id: string
          realtime_enabled?: boolean | null
          slug?: string | null
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number | null
          id?: string
          last_price_update?: string | null
          name?: string
          parent_id?: string | null
          price_check_frequency_hours?: number | null
          provider_id?: string
          realtime_enabled?: boolean | null
          slug?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "test_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "test_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      test_category_decisions: {
        Row: {
          canonical_category: string
          decided_at: string
          decided_by: string | null
          product_key: string
          provider_id: string
          reason: string
          test_name: string | null
        }
        ComputedFields: never
        Insert: {
          canonical_category: string
          decided_at?: string
          decided_by?: string | null
          product_key: string
          provider_id: string
          reason: string
          test_name?: string | null
        }
        Update: {
          canonical_category?: string
          decided_at?: string
          decided_by?: string | null
          product_key?: string
          provider_id?: string
          reason?: string
          test_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "test_category_decisions_canonical_category_fkey"
            columns: ["canonical_category"]
            isOneToOne: false
            referencedRelation: "category_pages"
            referencedColumns: ["slug"]
          },
        ]
      }
      test_results: {
        Row: {
          appointment_id: string | null
          biomarker_results: NonNullable<Json>
          created_at: string
          flagged_markers: string[] | null
          id: string
          interpretation: string | null
          pdf_url: string | null
          professional_notes: string | null
          provider_id: string | null
          result_date: string
          reviewed_by_professional: boolean | null
          test_master_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_id?: string | null
          biomarker_results: NonNullable<Json>
          created_at?: string
          flagged_markers?: string[] | null
          id?: string
          interpretation?: string | null
          pdf_url?: string | null
          professional_notes?: string | null
          provider_id?: string | null
          result_date: string
          reviewed_by_professional?: boolean | null
          test_master_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          appointment_id?: string | null
          biomarker_results?: NonNullable<Json>
          created_at?: string
          flagged_markers?: string[] | null
          id?: string
          interpretation?: string | null
          pdf_url?: string | null
          professional_notes?: string | null
          provider_id?: string | null
          result_date?: string
          reviewed_by_professional?: boolean | null
          test_master_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_results_test_master_id_fkey"
            columns: ["test_master_id"]
            isOneToOne: false
            referencedRelation: "tests_master"
            referencedColumns: ["id"]
          },
        ]
      }
      tests_master: {
        Row: {
          biomarkers: NonNullable<Json>
          category: string
          clinical_significance: string | null
          created_at: string
          description: string
          detailed_description: string | null
          fasting_required: boolean | null
          id: string
          is_active: boolean | null
          popularity_score: number | null
          preparation_instructions: string | null
          sample_type: string | null
          subcategory: string | null
          test_code: string | null
          test_name: string
          typical_turnaround_days: number | null
          updated_at: string
          who_should_take: string | null
        }
        ComputedFields: never
        Insert: {
          biomarkers: NonNullable<Json>
          category: string
          clinical_significance?: string | null
          created_at?: string
          description: string
          detailed_description?: string | null
          fasting_required?: boolean | null
          id?: string
          is_active?: boolean | null
          popularity_score?: number | null
          preparation_instructions?: string | null
          sample_type?: string | null
          subcategory?: string | null
          test_code?: string | null
          test_name: string
          typical_turnaround_days?: number | null
          updated_at?: string
          who_should_take?: string | null
        }
        Update: {
          biomarkers?: NonNullable<Json>
          category?: string
          clinical_significance?: string | null
          created_at?: string
          description?: string
          detailed_description?: string | null
          fasting_required?: boolean | null
          id?: string
          is_active?: boolean | null
          popularity_score?: number | null
          preparation_instructions?: string | null
          sample_type?: string | null
          subcategory?: string | null
          test_code?: string | null
          test_name?: string
          typical_turnaround_days?: number | null
          updated_at?: string
          who_should_take?: string | null
        }
        Relationships: []
      }
      translations_cache: {
        Row: {
          created_at: string
          id: string
          language: string
          namespace: string | null
          source_hash: string
          source_text: string
          translated_text: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          language: string
          namespace?: string | null
          source_hash: string
          source_text: string
          translated_text: string
        }
        Update: {
          created_at?: string
          id?: string
          language?: string
          namespace?: string | null
          source_hash?: string
          source_text?: string
          translated_text?: string
        }
        Relationships: []
      }
      uploaded_test_results: {
        Row: {
          created_at: string | null
          file_url: string | null
          id: string
          notes: string | null
          parsed_data: Json | null
          provider_id: string | null
          test_date: string
          test_name: string
          updated_at: string | null
          uploaded_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          file_url?: string | null
          id?: string
          notes?: string | null
          parsed_data?: Json | null
          provider_id?: string | null
          test_date: string
          test_name: string
          updated_at?: string | null
          uploaded_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          file_url?: string | null
          id?: string
          notes?: string | null
          parsed_data?: Json | null
          provider_id?: string | null
          test_date?: string
          test_name?: string
          updated_at?: string | null
          uploaded_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_consents: {
        Row: {
          consent_date: string
          consent_given: boolean
          consent_type: string
          consent_withdrawn_date: string | null
          created_at: string
          id: string
          ip_address: unknown
          user_agent: string | null
          user_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          consent_date?: string
          consent_given?: boolean
          consent_type: string
          consent_withdrawn_date?: string | null
          created_at?: string
          id?: string
          ip_address?: unknown
          user_agent?: string | null
          user_id: string
          version: string
        }
        Update: {
          consent_date?: string
          consent_given?: boolean
          consent_type?: string
          consent_withdrawn_date?: string | null
          created_at?: string
          id?: string
          ip_address?: unknown
          user_agent?: string | null
          user_id?: string
          version?: string
        }
        Relationships: []
      }
      user_events: {
        Row: {
          anonymous_id: string | null
          created_at: string
          duration_ms: number | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          event_name: string
          event_type: string
          id: string
          page_title: string | null
          page_url: string | null
          properties: Json | null
          referrer_url: string | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name: string
          event_type: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name?: string
          event_type?: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      user_events_2025: {
        Row: {
          anonymous_id: string | null
          created_at: string
          duration_ms: number | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          event_name: string
          event_type: string
          id: string
          page_title: string | null
          page_url: string | null
          properties: Json | null
          referrer_url: string | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name: string
          event_type: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name?: string
          event_type?: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      user_events_2026: {
        Row: {
          anonymous_id: string | null
          created_at: string
          duration_ms: number | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          event_name: string
          event_type: string
          id: string
          page_title: string | null
          page_url: string | null
          properties: Json | null
          referrer_url: string | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name: string
          event_type: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name?: string
          event_type?: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      user_events_2027: {
        Row: {
          anonymous_id: string | null
          created_at: string
          duration_ms: number | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          event_name: string
          event_type: string
          id: string
          page_title: string | null
          page_url: string | null
          properties: Json | null
          referrer_url: string | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name: string
          event_type: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name?: string
          event_type?: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      user_events_2028: {
        Row: {
          anonymous_id: string | null
          created_at: string
          duration_ms: number | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          event_name: string
          event_type: string
          id: string
          page_title: string | null
          page_url: string | null
          properties: Json | null
          referrer_url: string | null
          session_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name: string
          event_type: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id: string
          user_id?: string | null
        }
        Update: {
          anonymous_id?: string | null
          created_at?: string
          duration_ms?: number | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          event_name?: string
          event_type?: string
          id?: string
          page_title?: string | null
          page_url?: string | null
          properties?: Json | null
          referrer_url?: string | null
          session_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      user_health_data: {
        Row: {
          created_at: string | null
          data_source: string
          id: string
          metric_type: string
          recorded_at: string
          synced_at: string | null
          unit: string | null
          user_id: string
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          data_source: string
          id?: string
          metric_type: string
          recorded_at: string
          synced_at?: string | null
          unit?: string | null
          user_id: string
          value: number
        }
        Update: {
          created_at?: string | null
          data_source?: string
          id?: string
          metric_type?: string
          recorded_at?: string
          synced_at?: string | null
          unit?: string | null
          user_id?: string
          value?: number
        }
        Relationships: []
      }
      user_health_scores: {
        Row: {
          calculated_at: string | null
          created_at: string | null
          heart_score: number | null
          hormonal_score: number | null
          id: string
          metabolic_score: number | null
          nutritional_score: number | null
          overall_score: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          calculated_at?: string | null
          created_at?: string | null
          heart_score?: number | null
          hormonal_score?: number | null
          id?: string
          metabolic_score?: number | null
          nutritional_score?: number | null
          overall_score?: number | null
          user_id: string
        }
        Update: {
          calculated_at?: string | null
          created_at?: string | null
          heart_score?: number | null
          hormonal_score?: number | null
          id?: string
          metabolic_score?: number | null
          nutritional_score?: number | null
          overall_score?: number | null
          user_id?: string
        }
        Relationships: []
      }
      user_preferences: {
        Row: {
          created_at: string
          dashboard_layout: Json | null
          id: string
          notification_push: boolean | null
          preferred_language: string | null
          preferred_units: string | null
          recommendation_comprehensiveness_weight: number | null
          recommendation_price_weight: number | null
          recommendation_speed_weight: number | null
          saved_filters: Json | null
          theme: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dashboard_layout?: Json | null
          id?: string
          notification_push?: boolean | null
          preferred_language?: string | null
          preferred_units?: string | null
          recommendation_comprehensiveness_weight?: number | null
          recommendation_price_weight?: number | null
          recommendation_speed_weight?: number | null
          saved_filters?: Json | null
          theme?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          dashboard_layout?: Json | null
          id?: string
          notification_push?: boolean | null
          preferred_language?: string | null
          preferred_units?: string | null
          recommendation_comprehensiveness_weight?: number | null
          recommendation_price_weight?: number | null
          recommendation_speed_weight?: number | null
          saved_filters?: Json | null
          theme?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          account_status: string | null
          address_line1: string | null
          address_line2: string | null
          city: string | null
          country: string | null
          created_at: string
          date_of_birth: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          first_name: string | null
          gender: string | null
          id: string
          last_login: string | null
          last_name: string | null
          phone_number: string | null
          postal_code: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_status?: string | null
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          date_of_birth?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          first_name?: string | null
          gender?: string | null
          id?: string
          last_login?: string | null
          last_name?: string | null
          phone_number?: string | null
          postal_code?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          account_status?: string | null
          address_line1?: string | null
          address_line2?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          date_of_birth?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          first_name?: string | null
          gender?: string | null
          id?: string
          last_login?: string | null
          last_name?: string | null
          phone_number?: string | null
          postal_code?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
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
          role?: Database["public"]["Enums"]["app_role"]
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
      user_sessions: {
        Row: {
          anonymous_id: string | null
          browser: string | null
          browser_version: string | null
          city: string | null
          country: string | null
          created_at: string
          device_type: string | null
          duration_seconds: number | null
          ended_at: string | null
          entry_page: string | null
          event_count: number | null
          exit_page: string | null
          id: string
          ip_hash: string | null
          is_bot: boolean | null
          is_returning: boolean | null
          last_seen_at: string | null
          os: string | null
          os_version: string | null
          page_count: number | null
          referrer: string | null
          region: string | null
          screen_height: number | null
          screen_width: number | null
          session_id: string
          started_at: string
          user_id: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
          utm_term: string | null
        }
        ComputedFields: never
        Insert: {
          anonymous_id?: string | null
          browser?: string | null
          browser_version?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          duration_seconds?: number | null
          ended_at?: string | null
          entry_page?: string | null
          event_count?: number | null
          exit_page?: string | null
          id?: string
          ip_hash?: string | null
          is_bot?: boolean | null
          is_returning?: boolean | null
          last_seen_at?: string | null
          os?: string | null
          os_version?: string | null
          page_count?: number | null
          referrer?: string | null
          region?: string | null
          screen_height?: number | null
          screen_width?: number | null
          session_id: string
          started_at?: string
          user_id?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Update: {
          anonymous_id?: string | null
          browser?: string | null
          browser_version?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          device_type?: string | null
          duration_seconds?: number | null
          ended_at?: string | null
          entry_page?: string | null
          event_count?: number | null
          exit_page?: string | null
          id?: string
          ip_hash?: string | null
          is_bot?: boolean | null
          is_returning?: boolean | null
          last_seen_at?: string | null
          os?: string | null
          os_version?: string | null
          page_count?: number | null
          referrer?: string | null
          region?: string | null
          screen_height?: number | null
          screen_width?: number | null
          session_id?: string
          started_at?: string
          user_id?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
          utm_term?: string | null
        }
        Relationships: []
      }
      web_vitals: {
        Row: {
          connection_type: string | null
          created_at: string
          device_type: string | null
          id: string
          metric: string
          navigation_type: string | null
          rating: string | null
          route: string | null
          session_hash: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          connection_type?: string | null
          created_at?: string
          device_type?: string | null
          id?: string
          metric: string
          navigation_type?: string | null
          rating?: string | null
          route?: string | null
          session_hash?: string | null
          value: number
        }
        Update: {
          connection_type?: string | null
          created_at?: string
          device_type?: string | null
          id?: string
          metric?: string
          navigation_type?: string | null
          rating?: string | null
          route?: string | null
          session_hash?: string | null
          value?: number
        }
        Relationships: []
      }
    }
    Views: {
      api_v1_biomarker_offers: {
        Row: {
          biomarker_abbreviation: string | null
          biomarker_category: string | null
          biomarker_count: number | null
          biomarker_count_qualifier: string | null
          biomarker_id: string | null
          biomarker_name: string | null
          clinic_visit_available: boolean | null
          collection_fee_gbp: number | null
          collection_fee_type: string | null
          food_count: number | null
          home_kit_available: boolean | null
          in_stock: boolean | null
          is_addon: boolean | null
          last_checked_at: string | null
          measurement_type: string | null
          panel_label: string | null
          price_check_stale: boolean | null
          price_gbp: number | null
          provider_id: string | null
          provider_name: string | null
          provider_url: string | null
          sample_type: string | null
          test_id: string | null
          test_name: string | null
          total_expected_cost_gbp: number | null
          turnaround_days: number | null
          turnaround_text: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      api_v1_biomarkers: {
        Row: {
          abbreviation: string | null
          category: string | null
          cheapest_standalone_test_gbp: number | null
          id: string | null
          name: string | null
          provider_count: number | null
          synonyms: string[] | null
          test_count: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      api_v1_categories: {
        Row: {
          category: string | null
          provider_count: number | null
          test_count: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      api_v1_coverage: {
        Row: {
          addon_tests: number | null
          data_last_checked_at: string | null
          standalone_tests: number | null
          standalone_tests_without_biomarker_list: number | null
          standalone_tests_without_matched_biomarkers: number | null
          tests_with_stale_price_check: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      api_v1_providers: {
        Row: {
          accreditation_checked_on: string | null
          accreditations: Json | null
          addon_count: number | null
          companies_house_number: string | null
          id: string | null
          legal_name: string | null
          max_total_expected_cost_gbp: number | null
          min_total_expected_cost_gbp: number | null
          name: string | null
          offers_clinic_visits: boolean | null
          offers_home_kits: boolean | null
          prices_last_checked_at: string | null
          test_count: number | null
          website_url: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      api_v1_tests: {
        Row: {
          biomarker_count: number | null
          biomarker_count_qualifier: string | null
          biomarkers: Json | null
          category: string | null
          clinic_phlebotomy_cost_gbp: number | null
          clinic_visit_available: boolean | null
          clinical_review_fee_gbp: number | null
          clinical_review_stated: boolean | null
          clinical_review_type: string | null
          collection_fee_gbp: number | null
          collection_fee_type: string | null
          collection_method: string | null
          food_count: number | null
          gender_specific: string | null
          home_kit_available: boolean | null
          home_phlebotomy_cost_gbp: number | null
          id: string | null
          in_stock: boolean | null
          is_addon: boolean | null
          last_checked_at: string | null
          location_options: Json | null
          measurement_type: string | null
          panel_label: string | null
          price_check_stale: boolean | null
          price_gbp: number | null
          provider_id: string | null
          provider_name: string | null
          provider_url: string | null
          provider_url_verified: boolean | null
          sample_type: string | null
          test_name: string | null
          total_expected_cost_gbp: number | null
          total_includes_collection_fee: boolean | null
          turnaround_days: number | null
          turnaround_text: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      biomarker_data_quality: {
        Row: {
          biomarker_count: number | null
          issue: string | null
          list_length: number | null
          provider_id: string | null
          provider_test_id: string | null
          test_name: string | null
          unresolved_labels: number | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          biomarker_count?: number | null
          issue?: never
          list_length?: never
          provider_id?: string | null
          provider_test_id?: string | null
          test_name?: string | null
          unresolved_labels?: never
          url?: string | null
        }
        Update: {
          biomarker_count?: number | null
          issue?: never
          list_length?: never
          provider_id?: string | null
          provider_test_id?: string | null
          test_name?: string | null
          unresolved_labels?: never
          url?: string | null
        }
        Relationships: []
      }
      biomarker_knowledge_hub: {
        Row: {
          category: string | null
          clinical_description: string | null
          created_at: string | null
          effective_date_time: string | null
          embedding: string | null
          id: string | null
          last_updated: string | null
          loinc_code: string | null
          name: string | null
          reference_range_json: Json | null
          related_symptoms: string[] | null
          snomed_code: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          category?: never
          clinical_description?: never
          created_at?: string | null
          effective_date_time?: string | null
          embedding?: string | null
          id?: string | null
          last_updated?: string | null
          loinc_code?: string | null
          name?: string | null
          reference_range_json?: never
          related_symptoms?: never
          snomed_code?: string | null
          status?: string | null
        }
        Update: {
          category?: never
          clinical_description?: never
          created_at?: string | null
          effective_date_time?: string | null
          embedding?: string | null
          id?: string | null
          last_updated?: string | null
          loinc_code?: string | null
          name?: string | null
          reference_range_json?: never
          related_symptoms?: never
          snomed_code?: string | null
          status?: string | null
        }
        Relationships: []
      }
      biomarker_library_public: {
        Row: {
          abbreviation: string | null
          biomarker_name: string | null
          biomaterial: string | null
          body_system: string | null
          category: string | null
          clinical_significance: string | null
          description: string | null
          id: string | null
          last_reviewed_at: string | null
          normal_range_female: string | null
          normal_range_male: string | null
          provider_count: number | null
          reference_ranges: Json | null
          related_articles: Json | null
          reviewed_by: string | null
          slug: string | null
          synonyms: string[] | null
          test_count: number | null
          unit_of_measurement: string | null
          updated_at: string | null
          what_affects_it: string | null
          what_it_measures: string | null
          when_to_retest: string | null
          why_it_matters: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      biomarker_provider_comparison: {
        Row: {
          biomarker_id: string | null
          biomarker_name: string | null
          category_consumer: string | null
          clinic_visit_available: boolean | null
          home_kit_available: boolean | null
          price: number | null
          provider_id: string | null
          provider_test_id: string | null
          sample_type: string | null
          test_name: string | null
          turnaround_days_text: string | null
          url: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      biomarker_terminology_coverage: {
        Row: {
          category_clinical: string | null
          category_consumer: string | null
          has_loinc_candidate: boolean | null
          has_snomed_candidate: boolean | null
          id: string | null
          loinc_verified: boolean | null
          name: string | null
          snomed_verified: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      biomarkers_canonical: {
        Row: {
          abbreviation: string | null
          alternate_units: Json | null
          biomarker_code: string | null
          biomaterial: string | null
          body_system: string | null
          category_clinical: string | null
          category_consumer: string | null
          clinical_description: string | null
          clinical_significance: string | null
          clinical_tips: string[] | null
          created_at: string | null
          icon: string | null
          id: string | null
          interpretation_guide: Json | null
          last_reviewed_at: string | null
          last_updated: string | null
          legacy_category: string | null
          legacy_codes: string[] | null
          lifestyle_factors: string[] | null
          loinc_code: string | null
          name: string | null
          normal_range_female: string | null
          normal_range_male: string | null
          reference_ranges: Json | null
          related_articles: Json | null
          related_conditions: string[] | null
          related_tests: string[] | null
          reviewed_by: string | null
          snomed_code: string | null
          source_systems: string[] | null
          symptoms_linked: string[] | null
          synonyms: string[] | null
          unit: string | null
          what_affects_it: string | null
          what_it_measures: string | null
          when_to_retest: string | null
          why_it_matters: string | null
        }
        ComputedFields: never
        Insert: {
          abbreviation?: string | null
          alternate_units?: Json | null
          biomarker_code?: string | null
          biomaterial?: string | null
          body_system?: string | null
          category_clinical?: string | null
          category_consumer?: string | null
          clinical_description?: never
          clinical_significance?: string | null
          clinical_tips?: string[] | null
          created_at?: string | null
          icon?: string | null
          id?: string | null
          interpretation_guide?: Json | null
          last_reviewed_at?: string | null
          last_updated?: string | null
          legacy_category?: string | null
          legacy_codes?: string[] | null
          lifestyle_factors?: string[] | null
          loinc_code?: string | null
          name?: string | null
          normal_range_female?: string | null
          normal_range_male?: string | null
          reference_ranges?: Json | null
          related_articles?: Json | null
          related_conditions?: string[] | null
          related_tests?: string[] | null
          reviewed_by?: string | null
          snomed_code?: string | null
          source_systems?: string[] | null
          symptoms_linked?: string[] | null
          synonyms?: string[] | null
          unit?: string | null
          what_affects_it?: string | null
          what_it_measures?: never
          when_to_retest?: string | null
          why_it_matters?: never
        }
        Update: {
          abbreviation?: string | null
          alternate_units?: Json | null
          biomarker_code?: string | null
          biomaterial?: string | null
          body_system?: string | null
          category_clinical?: string | null
          category_consumer?: string | null
          clinical_description?: never
          clinical_significance?: string | null
          clinical_tips?: string[] | null
          created_at?: string | null
          icon?: string | null
          id?: string | null
          interpretation_guide?: Json | null
          last_reviewed_at?: string | null
          last_updated?: string | null
          legacy_category?: string | null
          legacy_codes?: string[] | null
          lifestyle_factors?: string[] | null
          loinc_code?: string | null
          name?: string | null
          normal_range_female?: string | null
          normal_range_male?: string | null
          reference_ranges?: Json | null
          related_articles?: Json | null
          related_conditions?: string[] | null
          related_tests?: string[] | null
          reviewed_by?: string | null
          snomed_code?: string | null
          source_systems?: string[] | null
          symptoms_linked?: string[] | null
          synonyms?: string[] | null
          unit?: string | null
          what_affects_it?: string | null
          what_it_measures?: never
          when_to_retest?: string | null
          why_it_matters?: never
        }
        Relationships: []
      }
      biomarkers_library: {
        Row: {
          alternate_units: Json | null
          biomarker_code: string | null
          biomarker_name: string | null
          biomaterial: string | null
          body_system: string | null
          category: string | null
          clinical_significance: string | null
          created_at: string | null
          description: string | null
          id: string | null
          interpretation_guide: Json | null
          last_reviewed_at: string | null
          lifestyle_factors: string[] | null
          normal_range_female: string | null
          normal_range_male: string | null
          reference_ranges: Json | null
          related_articles: Json | null
          related_conditions: string[] | null
          reviewed_by: string | null
          synonyms: string[] | null
          unit_of_measurement: string | null
          updated_at: string | null
          what_affects_it: string | null
          what_it_measures: string | null
          when_to_retest: string | null
          why_it_matters: string | null
        }
        ComputedFields: never
        Insert: {
          alternate_units?: Json | null
          biomarker_code?: never
          biomarker_name?: string | null
          biomaterial?: string | null
          body_system?: string | null
          category?: never
          clinical_significance?: string | null
          created_at?: string | null
          description?: never
          id?: string | null
          interpretation_guide?: Json | null
          last_reviewed_at?: string | null
          lifestyle_factors?: string[] | null
          normal_range_female?: string | null
          normal_range_male?: string | null
          reference_ranges?: Json | null
          related_articles?: Json | null
          related_conditions?: string[] | null
          reviewed_by?: string | null
          synonyms?: string[] | null
          unit_of_measurement?: string | null
          updated_at?: string | null
          what_affects_it?: string | null
          what_it_measures?: never
          when_to_retest?: string | null
          why_it_matters?: never
        }
        Update: {
          alternate_units?: Json | null
          biomarker_code?: never
          biomarker_name?: string | null
          biomaterial?: string | null
          body_system?: string | null
          category?: never
          clinical_significance?: string | null
          created_at?: string | null
          description?: never
          id?: string | null
          interpretation_guide?: Json | null
          last_reviewed_at?: string | null
          lifestyle_factors?: string[] | null
          normal_range_female?: string | null
          normal_range_male?: string | null
          reference_ranges?: Json | null
          related_articles?: Json | null
          related_conditions?: string[] | null
          reviewed_by?: string | null
          synonyms?: string[] | null
          unit_of_measurement?: string | null
          updated_at?: string | null
          what_affects_it?: string | null
          what_it_measures?: never
          when_to_retest?: string | null
          why_it_matters?: never
        }
        Relationships: []
      }
      catalogue_freshness: {
        Row: {
          active_tests: number | null
          hours_since_scrape: number | null
          last_scraped_at: string | null
          missing_biomarkers: number | null
          missing_total_cost: number | null
          missing_turnaround: number | null
          provider_name: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      comparison_test_groups: {
        Row: {
          category: string | null
          group_key: string | null
          group_provider_count: number | null
          group_size: number | null
          provider_id: string | null
          provider_test_id: string | null
          test_name: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      provider_image_audit_latest: {
        Row: {
          category: string | null
          checked_at: string | null
          missing: number | null
          ok: number | null
          pct_ok: number | null
          placeholder: number | null
          provider_id: string | null
          total: number | null
          unreachable: number | null
          wrong_host: number | null
          wrong_type: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      provider_tests_needing_rescrape: {
        Row: {
          biomarker_count: number | null
          labels_matched: number | null
          labels_scraped: number | null
          provider_id: string | null
          provider_test_id: string | null
          test_name: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      terminology_verification_queue: {
        Row: {
          biomarker_name: string | null
          category_clinical: string | null
          code: string | null
          code_source: string | null
          code_system: string | null
          id: string | null
          release_version: string | null
          term: string | null
          updated_at: string | null
          verification_status: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      unified_audit_log: {
        Row: {
          action: string | null
          actor_id: string | null
          event_time: string | null
          id: string | null
          ip_address: string | null
          payload: Json | null
          severity: string | null
          source: string | null
          target_id: string | null
          target_table: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      unified_provider_tests: {
        Row: {
          biomarker_count: number | null
          biomarker_count_qualifier: string | null
          biomarkers_list: Json | null
          biomarkers_listed: number | null
          body_system: string | null
          category_primary: string | null
          clinic_visit_available: boolean | null
          clinical_review_fee: number | null
          clinical_review_type: string | null
          collection_fee_amount: number | null
          collection_fee_note: string | null
          collection_fee_type: string | null
          collection_method: string | null
          description: string | null
          discount_percentage: number | null
          food_count: number | null
          home_kit_available: boolean | null
          id: string | null
          image_url: string | null
          in_stock: boolean | null
          is_addon: boolean | null
          is_popular: boolean | null
          lab_cqc_regulated: boolean | null
          lab_iso15189: boolean | null
          lab_ukas_accredited: boolean | null
          location_options: Json | null
          measurement_type: string | null
          original_price: number | null
          panel_label: string | null
          popularity_rank: number | null
          price: number | null
          price_checked_at: string | null
          provider_id: string | null
          provider_name: string | null
          sample_type: string | null
          sample_type_raw: string | null
          scraped_at: string | null
          test_name: string | null
          total_expected_cost: number | null
          turnaround_days_text: string | null
          updated_at: string | null
          url: string | null
          url_verified: boolean | null
        }
        ComputedFields: never
        Relationships: []
      }
      unresolved_biomarker_labels: {
        Row: {
          raw_label: string | null
          seen_from_providers: string[] | null
          times_seen: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_ai_ops_summary: {
        Row: {
          avg_latency_ms: number | null
          avg_tokens: number | null
          failed: number | null
          job_type: string | null
          last_call_at: string | null
          successful: number | null
          total_calls: number | null
          total_cost_usd: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_commercial_funnel: {
        Row: {
          event_count: number | null
          funnel_stage: string | null
          unique_sessions: number | null
          unique_users: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_executive_kpis: {
        Row: {
          active_products: number | null
          active_providers: number | null
          ai_failures_24h: number | null
          avg_provider_health: number | null
          critical_alerts: number | null
          open_alerts: number | null
          revenue_30d: number | null
          scraper_failures_24h: number | null
          sessions_30d: number | null
          unique_visitors_30d: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_provider_health_latest: {
        Row: {
          active_products: number | null
          affiliate_health: number | null
          avg_product_score: number | null
          broken_affiliate_links: number | null
          catalogue_completeness: number | null
          compliance_status: string | null
          computed_at: string | null
          consecutive_failures: number | null
          conversion_rate: number | null
          health_score: number | null
          id: string | null
          last_scrape_at: string | null
          last_scrape_success: boolean | null
          products_with_biomarkers: number | null
          products_with_image: number | null
          products_with_price: number | null
          provider_id: string | null
          scrape_reliability: number | null
          total_affiliate_clicks: number | null
          total_page_views: number | null
          total_products: number | null
          total_revenue: number | null
          trust_score: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_scrape_ops_recent: {
        Row: {
          biomarker_changes: number | null
          completed_at: string | null
          created_at: string | null
          duration_ms: number | null
          error_message: string | null
          function_name: string | null
          price_changes: number | null
          products_added: number | null
          products_found: number | null
          products_removed: number | null
          products_updated: number | null
          provider_id: string | null
          retry_count: number | null
          started_at: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          biomarker_changes?: number | null
          completed_at?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          function_name?: string | null
          price_changes?: number | null
          products_added?: number | null
          products_found?: number | null
          products_removed?: number | null
          products_updated?: number | null
          provider_id?: string | null
          retry_count?: number | null
          started_at?: string | null
          status?: string | null
        }
        Update: {
          biomarker_changes?: number | null
          completed_at?: string | null
          created_at?: string | null
          duration_ms?: number | null
          error_message?: string | null
          function_name?: string | null
          price_changes?: number | null
          products_added?: number | null
          products_found?: number | null
          products_removed?: number | null
          products_updated?: number | null
          provider_id?: string | null
          retry_count?: number | null
          started_at?: string | null
          status?: string | null
        }
        Relationships: []
      }
      v_unresolved_alerts: {
        Row: {
          alert_type: string | null
          entity_id: string | null
          entity_name: string | null
          entity_type: string | null
          first_seen_at: string | null
          id: string | null
          last_seen_at: string | null
          message: string | null
          metadata: Json | null
          occurrence_count: number | null
          severity: string | null
          source: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          alert_type?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          first_seen_at?: string | null
          id?: string | null
          last_seen_at?: string | null
          message?: string | null
          metadata?: Json | null
          occurrence_count?: number | null
          severity?: string | null
          source?: string | null
          title?: string | null
        }
        Update: {
          alert_type?: string | null
          entity_id?: string | null
          entity_name?: string | null
          entity_type?: string | null
          first_seen_at?: string | null
          id?: string | null
          last_seen_at?: string | null
          message?: string | null
          metadata?: Json | null
          occurrence_count?: number | null
          severity?: string | null
          source?: string | null
          title?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_acknowledge_alert: {
        Args: { p_id: string; p_on?: boolean }
        Returns: boolean
      }
      admin_alert_recipient_addresses: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          in_use: boolean
        }[]
      }
      admin_apply_biomarker_list: {
        Args: { p_run_id: string; p_test_id: string; p_updated_at: string }
        Returns: Json
      }
      admin_category_review: { Args: { p_search?: string }; Returns: Json }
      admin_change_incident: {
        Args: { p_change: string; p_id: string; p_note?: string }
        Returns: undefined
      }
      admin_confirm_test_categories: {
        Args: { p_changes: Json }
        Returns: Json
      }
      admin_consumer_complaints: { Args: { p_limit?: number }; Returns: Json }
      admin_cron_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          avg_duration_ms_24h: number
          failures_24h: number
          jobname: string
          last_duration_ms: number
          last_error: string
          last_run_at: string
          last_status: string
          runs_24h: number
          schedule: string
        }[]
      }
      admin_erase_complaint: {
        Args: { p_id: string; p_reason: string }
        Returns: Json
      }
      admin_erase_person: {
        Args: { p_email: string; p_reason: string; p_session: string }
        Returns: Json
      }
      admin_function_stats: {
        Args: { p_hours?: number }
        Returns: {
          calls: number
          failures: number
          function_name: string
          last_called_at: string
          last_failure: string
          last_failure_at: string
          last_failure_caller: string
          p50_ms: number
          p95_ms: number
          p99_ms: number
          refused: number
        }[]
      }
      admin_live_metrics: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_person_data: {
        Args: { p_email?: string; p_session?: string }
        Returns: Json
      }
      admin_platform_health: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_price_sync_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_provider_accreditations: {
        Args: Record<PropertyKey, never>
        Returns: {
          checked_on: string
          covers_testing: boolean
          evidence_url: string
          holder_is_partner: boolean
          holder_name: string
          is_shown: boolean
          listed_tests: number
          note: string
          provider_id: string
          provider_name: string
          reference: string
          register_url: string
          research_source: string
          scheme: string
          scope_note: string
          status: string
        }[]
      }
      admin_provider_scores: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_request_price_sync: { Args: { p_provider?: string }; Returns: Json }
      admin_set_category_rule: {
        Args: {
          p_category: string
          p_provider_id: string
          p_source_section: string
        }
        Returns: Json
      }
      admin_set_provider_score_hidden: {
        Args: { p_hidden: boolean; p_provider_id: string; p_reason: string }
        Returns: undefined
      }
      admin_set_test_master: {
        Args: { p_from: string; p_test_id: string; p_to: string }
        Returns: Json
      }
      admin_test_mapper_counts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_soc_incident_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          incidents: number
          severity: string
          source: string
        }[]
      }
      admin_soc_summary: { Args: { p_days?: number }; Returns: Json }
      affiliate_click_admit: {
        Args: {
          p_address_cap: number
          p_hourly_cap: number
          p_ip_hash: string
          p_label_over: number
        }
        Returns: string
      }
      affiliate_click_rate_hit: {
        Args: { p_ip_hash: string; p_limit?: number }
        Returns: boolean
      }
      affiliate_performance: {
        Args: { p_from: string; p_provider?: string; p_to: string }
        Returns: Json
      }
      apify_ingest_secret: { Args: Record<PropertyKey, never>; Returns: string }
      apply_audit_retention: {
        Args: Record<PropertyKey, never>
        Returns: {
          rows_deleted: number
          source: string
        }[]
      }
      begin_promotion_run: { Args: Record<PropertyKey, never>; Returns: string }
      call_edge_with_automations: {
        Args: { p_body?: Json; p_url: string }
        Returns: number
      }
      call_edge_with_service_role: {
        Args: { p_body?: Json; p_url: string }
        Returns: number
      }
      call_with_cron_secret: {
        Args: { p_body?: Json; p_timeout_ms?: number; p_url: string }
        Returns: number
      }
      call_with_publishable_key: {
        Args: { p_body?: Json; p_timeout_ms?: number; p_url: string }
        Returns: number
      }
      category_for_test: {
        Args: { p_provider_id: string; p_section: string; p_url: string }
        Returns: {
          canonical_category: string
          decided_by: string
          reason: string
        }[]
      }
      category_section_key: { Args: { p_label: string }; Returns: string }
      category_text_to_canonical: {
        Args: { _category: string }
        Returns: string
      }
      cleanup_old_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      daily_limit_hit: {
        Args: { p_client_key: string; p_endpoint: string; p_limit: number }
        Returns: number
      }
      end_account_sessions: { Args: { p_user_id: string }; Returns: number }
      get_apify_token: { Args: Record<PropertyKey, never>; Returns: string }
      get_biomarker_validation_issues: {
        Args: Record<PropertyKey, never>
        Returns: {
          biomarker_count: number
          biomarkers_list: Json
          category: string
          id: string
          issue: string
          provider_id: string
          scraped_at: string
          test_name: string
          updated_at: string
          url: string
        }[]
      }
      get_encryption_key: { Args: Record<PropertyKey, never>; Returns: string }
      get_registered_user_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      has_live_consent: {
        Args: { p_type: string; p_user: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_affiliate_conversions: { Args: { p_rows: Json }; Returns: Json }
      import_terminology_codes: {
        Args: {
          p_payload: Json
          p_release?: string
          p_source?: string
          p_system: string
        }
        Returns: {
          inserted: number
          linked: number
          unlinked: number
        }[]
      }
      is_current_user_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_listed_provider: { Args: { p_provider_id: string }; Returns: boolean }
      log_data_access_with_reason: {
        Args: {
          _classification?: string
          _purpose?: string
          _reason_code: string
          _record_id: string
          _table_name: string
        }
        Returns: string
      }
      lov_tables_without_policies: {
        Args: Record<PropertyKey, never>
        Returns: {
          schemaname: string
          tablename: string
        }[]
      }
      match_biomarkers: {
        Args: {
          match_count?: number
          match_threshold?: number
          query_embedding: string
        }
        Returns: {
          category: string
          clinical_description: string
          id: string
          name: string
          related_symptoms: string[]
          similarity: number
          snomed_code: string
        }[]
      }
      mcp_business_summary: { Args: { p_days?: number }; Returns: Json }
      mcp_find_tests_by_biomarker: {
        Args: { p_limit?: number; p_max_price?: number; p_name: string }
        Returns: Json
      }
      mcp_get_provider: { Args: { p_provider_id: string }; Returns: Json }
      mcp_list_categories: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_tests: number
          name: string
          providers: number
          slug: string
        }[]
      }
      mcp_list_providers: {
        Args: Record<PropertyKey, never>
        Returns: {
          lab_cqc_regulated: boolean
          lab_iso15189: boolean
          lab_ukas_accredited: boolean
          latest_updated_at: string
          provider_id: string
          provider_name: string
          test_count: number
        }[]
      }
      mcp_log_denied_tool_call: { Args: { p_tool: string }; Returns: undefined }
      mcp_platform_health_counts: { Args: { p_hours?: number }; Returns: Json }
      mcp_price_movements: {
        Args: {
          p_days?: number
          p_direction?: string
          p_limit?: number
          p_min_change_percentage?: number
          p_provider?: string
        }
        Returns: Json
      }
      mcp_run_status_class: { Args: { p_status: string }; Returns: string }
      mcp_web_vitals_summary: {
        Args: { p_days?: number; p_limit?: number }
        Returns: Json
      }
      mhc_feed_page: { Args: { p_url: string }; Returns: Json }
      mhc_is_price_sync_command: {
        Args: { p_command: string }
        Returns: boolean
      }
      mhc_prefetch_shopify_feeds: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      mhc_price_sync_jobs: {
        Args: Record<PropertyKey, never>
        Returns: {
          job_name: string
          provider_id: string
          reads_shopify_feed: boolean
        }[]
      }
      mhc_process_manual_runs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      mhc_shopify_feed_urls: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      mhc_sync_secret: { Args: Record<PropertyKey, never>; Returns: string }
      newsletter_confirm: {
        Args: {
          p_consent_ip: unknown
          p_consent_user_agent: string
          p_token_hash: string
        }
        Returns: boolean
      }
      newsletter_request_confirmation: {
        Args: {
          p_email: string
          p_expires_at: string
          p_source: string
          p_token_hash: string
        }
        Returns: string
      }
      newsletter_unsubscribe: { Args: { p_token: string }; Returns: boolean }
      os_begin_plugin_sync: {
        Args: {
          p_manual_wait_seconds: number
          p_plugin: string
          p_running_seconds: number
          p_trigger: string
        }
        Returns: {
          log_id: number
          refused: string
          wait_seconds: number
        }[]
      }
      os_clicks_summary: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      os_get_plugin_secrets: { Args: { p_plugin: string }; Returns: Json }
      os_plugin_last_runs: {
        Args: Record<PropertyKey, never>
        Returns: {
          finished_at: string | null
          id: number
          message: string | null
          plugin_id: string
          records: number | null
          started_at: string
          status: string
          trigger: string
        }[]
      }
      os_plugin_secret_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          plugin_id: string
          secret_key: string
          updated_at: string
        }[]
      }
      os_previous_window: {
        Args: { p_from: string; p_to: string }
        Returns: Record<string, unknown>
      }
      os_revenue_summary: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      os_set_plugin_secret: {
        Args: { p_key: string; p_plugin: string; p_value: string }
        Returns: undefined
      }
      os_upsert_network_conversions: {
        Args: { p_rows: Json; p_source: string }
        Returns: Json
      }
      personal_health_records_enabled: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      price_syncs_frozen: { Args: Record<PropertyKey, never>; Returns: boolean }
      provider_test_name_key: { Args: { p_name: string }; Returns: string }
      provider_test_product_key: { Args: { p_url: string }; Returns: string }
      provider_test_product_path: { Args: { u: string }; Returns: string }
      rate_limit_add: {
        Args: {
          p_amount: number
          p_client_key: string
          p_endpoint: string
          p_limit: number
          p_window_seconds: number
        }
        Returns: boolean
      }
      rate_limit_hit: {
        Args: {
          p_client_key: string
          p_endpoint: string
          p_limit: number
          p_window_seconds?: number
        }
        Returns: boolean
      }
      reconcile_delisted_provider_tests: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      record_add_manual: {
        Args: { p_document_id: string; p_items: Json; p_report: Json }
        Returns: Json
      }
      record_admin_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      record_begin_upload: {
        Args: {
          p_bytes: number
          p_declared_own: boolean
          p_mime: string
          p_sha256: string
        }
        Returns: Json
      }
      record_delete_all: { Args: Record<PropertyKey, never>; Returns: number }
      record_delete_report: {
        Args: { p_report_id: string }
        Returns: undefined
      }
      record_edit_observation: {
        Args: {
          p_flag: string
          p_observation_id: string
          p_range_high: number
          p_range_low: number
          p_range_text: string
          p_unit: string
          p_value: string
          p_value_numeric: number
        }
        Returns: string
      }
      record_get_drafts: { Args: Record<PropertyKey, never>; Returns: Json }
      record_grant_consent: {
        Args: { p_type: string; p_version: string; p_wording_hash: string }
        Returns: string
      }
      record_purge_complete: {
        Args: { p_error?: string; p_queue_id: number }
        Returns: undefined
      }
      record_purge_due: {
        Args: { p_limit?: number }
        Returns: {
          queue_id: number
          storage_bucket: string
          storage_path: string
        }[]
      }
      record_reject_observation: {
        Args: { p_observation_id: string }
        Returns: undefined
      }
      record_release_report: {
        Args: { p_report_id: string }
        Returns: undefined
      }
      record_save_drafts: {
        Args: {
          p_document_id: string
          p_items: Json
          p_report: Json
          p_route: string
          p_version: string
        }
        Returns: Json
      }
      record_verify: { Args: { p_observation_ids: string[] }; Returns: number }
      record_withdraw_consent: { Args: { p_type: string }; Returns: undefined }
      refresh_provider_test_biomarkers: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      refresh_provider_test_biomarkers_impl: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      regenerate_mfa_backup_codes: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      resolve_canonical_category: {
        Args: { _provider_id: string; _source_section: string }
        Returns: string
      }
      resolve_categories_for_text: {
        Args: { _text: string }
        Returns: string[]
      }
      run_logged_cleanup: {
        Args: { _job_name: string; _sql: string }
        Returns: string
      }
      sanitize_popular_provider_tests: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      security_scan_facts: { Args: Record<PropertyKey, never>; Returns: Json }
      soc_signal_counts: {
        Args: { p_since: string }
        Returns: {
          entity: string
          signals: number
          source: string
        }[]
      }
      store_mfa_backup_codes: {
        Args: { p_codes: Json; p_user_id: string }
        Returns: number
      }
      system_health_check: { Args: Record<PropertyKey, never>; Returns: Json }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
      hi_adapter_kind:
        | "laboratory_api"
        | "partner_platform"
        | "fhir"
        | "document_upload"
        | "manual_entry"
      hi_adapter_status: "planned" | "sandbox" | "disabled" | "live"
      hi_cycle_phase:
        | "unknown"
        | "menstrual"
        | "follicular"
        | "ovulatory"
        | "luteal"
        | "not_applicable"
      hi_extraction_method:
        | "manual_entry"
        | "api"
        | "fhir"
        | "pdf_extraction"
        | "ocr"
        | "adapter"
      hi_menstrual_status:
        | "unknown"
        | "regular_cycling"
        | "irregular_cycling"
        | "pregnant"
        | "postpartum"
        | "perimenopausal"
        | "postmenopausal"
        | "hormonal_contraception"
        | "hrt"
        | "not_applicable"
      hi_notification_channel: "email" | "sms" | "push" | "in_app"
      hi_notification_status:
        | "pending"
        | "queued"
        | "sent"
        | "delivered"
        | "failed"
        | "suppressed"
      hi_org_role: "owner" | "admin" | "practitioner" | "support"
      hi_release_policy: "immediate" | "clinician_review" | "manual"
      hi_report_status:
        | "draft"
        | "awaiting_review"
        | "reviewed"
        | "released"
        | "superseded"
        | "cancelled"
      hi_validation_status: "pending" | "passed" | "failed" | "overridden"
      hi_value_type: "quantitative" | "qualitative" | "ratio" | "titre" | "text"
      hi_verification_status:
        | "unverified"
        | "confirmed"
        | "corrected"
        | "rejected"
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
      app_role: ["admin", "moderator", "user"],
      hi_adapter_kind: [
        "laboratory_api",
        "partner_platform",
        "fhir",
        "document_upload",
        "manual_entry",
      ],
      hi_adapter_status: ["planned", "sandbox", "disabled", "live"],
      hi_cycle_phase: [
        "unknown",
        "menstrual",
        "follicular",
        "ovulatory",
        "luteal",
        "not_applicable",
      ],
      hi_extraction_method: [
        "manual_entry",
        "api",
        "fhir",
        "pdf_extraction",
        "ocr",
        "adapter",
      ],
      hi_menstrual_status: [
        "unknown",
        "regular_cycling",
        "irregular_cycling",
        "pregnant",
        "postpartum",
        "perimenopausal",
        "postmenopausal",
        "hormonal_contraception",
        "hrt",
        "not_applicable",
      ],
      hi_notification_channel: ["email", "sms", "push", "in_app"],
      hi_notification_status: [
        "pending",
        "queued",
        "sent",
        "delivered",
        "failed",
        "suppressed",
      ],
      hi_org_role: ["owner", "admin", "practitioner", "support"],
      hi_release_policy: ["immediate", "clinician_review", "manual"],
      hi_report_status: [
        "draft",
        "awaiting_review",
        "reviewed",
        "released",
        "superseded",
        "cancelled",
      ],
      hi_validation_status: ["pending", "passed", "failed", "overridden"],
      hi_value_type: ["quantitative", "qualitative", "ratio", "titre", "text"],
      hi_verification_status: [
        "unverified",
        "confirmed",
        "corrected",
        "rejected",
      ],
    },
  },
} as const
