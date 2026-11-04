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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      artwork_models: {
        Row: {
          average_cost: number
          avg_work_days: number
          copies_made: number
          created_at: string
          id: string
          image: string
          items: Json
          mold_ids: Json
          name: string
          owner_user_id: string
          production_days: number
          sale_prices: Json
          size: string
          updated_at: string
        }
        Insert: {
          average_cost?: number
          avg_work_days?: number
          copies_made?: number
          created_at?: string
          id?: string
          image?: string
          items?: Json
          mold_ids?: Json
          name: string
          owner_user_id?: string
          production_days?: number
          sale_prices?: Json
          size?: string
          updated_at?: string
        }
        Update: {
          average_cost?: number
          avg_work_days?: number
          copies_made?: number
          created_at?: string
          id?: string
          image?: string
          items?: Json
          mold_ids?: Json
          name?: string
          owner_user_id?: string
          production_days?: number
          sale_prices?: Json
          size?: string
          updated_at?: string
        }
        Relationships: []
      }
      artwork_stock: {
        Row: {
          buyer_id: string | null
          cost_at_entry: number
          owner_user_id: string
          project_id: string
          sale_price: number | null
          sold_at: string | null
          state: string
          updated_at: string
        }
        Insert: {
          buyer_id?: string | null
          cost_at_entry: number
          owner_user_id?: string
          project_id: string
          sale_price?: number | null
          sold_at?: string | null
          state: string
          updated_at?: string
        }
        Update: {
          buyer_id?: string | null
          cost_at_entry?: number
          owner_user_id?: string
          project_id?: string
          sale_price?: number | null
          sold_at?: string | null
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "artwork_stock_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "artwork_stock_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          city: string
          code: string | null
          created_at: string
          id: string
          interest: string
          last_contact: string | null
          name: string
          next_follow_up: string | null
          notes: string
          organization: string
          owner_user_id: string
          phone: string
          phone_normalized: string | null
          seller_id: string | null
          stage: string
          type: string
          updated_at: string
          whatsapp: string
        }
        Insert: {
          city?: string
          code?: string | null
          created_at?: string
          id?: string
          interest?: string
          last_contact?: string | null
          name: string
          next_follow_up?: string | null
          notes?: string
          organization?: string
          owner_user_id?: string
          phone?: string
          phone_normalized?: string | null
          seller_id?: string | null
          stage?: string
          type?: string
          updated_at?: string
          whatsapp?: string
        }
        Update: {
          city?: string
          code?: string | null
          created_at?: string
          id?: string
          interest?: string
          last_contact?: string | null
          name?: string
          next_follow_up?: string | null
          notes?: string
          organization?: string
          owner_user_id?: string
          phone?: string
          phone_normalized?: string | null
          seller_id?: string | null
          stage?: string
          type?: string
          updated_at?: string
          whatsapp?: string
        }
        Relationships: [
          {
            foreignKeyName: "clients_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      commercial_campaign_attempts: {
        Row: {
          campaign_key: string
          created_at: string
          owner_user_id: string
          payload: Json
          region: string
          state: string
          updated_at: string
        }
        Insert: {
          campaign_key: string
          created_at?: string
          owner_user_id: string
          payload: Json
          region: string
          state: string
          updated_at?: string
        }
        Update: {
          campaign_key?: string
          created_at?: string
          owner_user_id?: string
          payload?: Json
          region?: string
          state?: string
          updated_at?: string
        }
        Relationships: []
      }
      commercial_mail_runtime_state: {
        Row: {
          entry_key: string
          expires_at: string
          kind: string
          owner_user_id: string
          payload: Json
        }
        Insert: {
          entry_key: string
          expires_at: string
          kind: string
          owner_user_id: string
          payload: Json
        }
        Update: {
          entry_key?: string
          expires_at?: string
          kind?: string
          owner_user_id?: string
          payload?: Json
        }
        Relationships: []
      }
      commercial_places: {
        Row: {
          address: string
          client_id: string
          created_at: string
          email: string
          id: string
          latitude: number | null
          longitude: number | null
          maps_url: string
          name: string
          next_visit: string | null
          notes: string
          owner_user_id: string
          phone: string
          sector: string
          seller_id: string
          source_id: string | null
          source_url: string
          status: string
          updated_at: string
          vicariate: string
          visits: Json
        }
        Insert: {
          address?: string
          client_id?: string
          created_at?: string
          email?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          maps_url?: string
          name: string
          next_visit?: string | null
          notes?: string
          owner_user_id?: string
          phone?: string
          sector?: string
          seller_id?: string
          source_id?: string | null
          source_url?: string
          status?: string
          updated_at?: string
          vicariate?: string
          visits?: Json
        }
        Update: {
          address?: string
          client_id?: string
          created_at?: string
          email?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          maps_url?: string
          name?: string
          next_visit?: string | null
          notes?: string
          owner_user_id?: string
          phone?: string
          sector?: string
          seller_id?: string
          source_id?: string | null
          source_url?: string
          status?: string
          updated_at?: string
          vicariate?: string
          visits?: Json
        }
        Relationships: []
      }
      commission_administrators: {
        Row: {
          created_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      commission_audit: {
        Row: {
          action: string
          actor_email: string
          actor_id: string
          after_data: Json | null
          before_data: Json | null
          created_at: string
          entity: string
          id: string
          owner_user_id: string
          record_id: string
        }
        Insert: {
          action: string
          actor_email?: string
          actor_id: string
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity: string
          id?: string
          owner_user_id: string
          record_id: string
        }
        Update: {
          action?: string
          actor_email?: string
          actor_id?: string
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity?: string
          id?: string
          owner_user_id?: string
          record_id?: string
        }
        Relationships: []
      }
      commission_payments: {
        Row: {
          amount: number
          created_at: string
          date: string
          historical_commission_id: string | null
          id: string
          method: string
          note: string
          owner_user_id: string
          project_id: string | null
          seller_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          date?: string
          historical_commission_id?: string | null
          id?: string
          method?: string
          note?: string
          owner_user_id?: string
          project_id?: string | null
          seller_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          date?: string
          historical_commission_id?: string | null
          id?: string
          method?: string
          note?: string
          owner_user_id?: string
          project_id?: string | null
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_payments_historical_commission_id_fkey"
            columns: ["historical_commission_id"]
            isOneToOne: false
            referencedRelation: "historical_commissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_payments_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_history: {
        Row: {
          channel: string
          client_id: string
          created_at: string
          date: string
          id: string
          note: string
          owner_user_id: string
        }
        Insert: {
          channel?: string
          client_id: string
          created_at?: string
          date?: string
          id?: string
          note?: string
          owner_user_id?: string
        }
        Update: {
          channel?: string
          client_id?: string
          created_at?: string
          date?: string
          id?: string
          note?: string
          owner_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_history_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_entries: {
        Row: {
          amount: number
          category: string
          concept: string
          created_at: string
          date: string
          id: string
          notes: string
          owner_user_id: string
          payable_auto: boolean
          production_step_id: string | null
          project_id: string | null
          quantity: number
          receipt: string | null
          scope: string
          stage: string
          supplier: string
          theoretical_quantity: number | null
          unit: string
          unit_cost: number
          updated_at: string
          waste_quantity: number | null
        }
        Insert: {
          amount?: number
          category?: string
          concept?: string
          created_at?: string
          date?: string
          id?: string
          notes?: string
          owner_user_id?: string
          payable_auto?: boolean
          production_step_id?: string | null
          project_id?: string | null
          quantity?: number
          receipt?: string | null
          scope?: string
          stage?: string
          supplier?: string
          theoretical_quantity?: number | null
          unit?: string
          unit_cost?: number
          updated_at?: string
          waste_quantity?: number | null
        }
        Update: {
          amount?: number
          category?: string
          concept?: string
          created_at?: string
          date?: string
          id?: string
          notes?: string
          owner_user_id?: string
          payable_auto?: boolean
          production_step_id?: string | null
          project_id?: string | null
          quantity?: number
          receipt?: string | null
          scope?: string
          stage?: string
          supplier?: string
          theoretical_quantity?: number | null
          unit?: string
          unit_cost?: number
          updated_at?: string
          waste_quantity?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cost_entries_production_step_id_fkey"
            columns: ["production_step_id"]
            isOneToOne: false
            referencedRelation: "production_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cost_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_activities: {
        Row: {
          action: string
          channel: string | null
          contacted_on: string | null
          created_at: string
          from_stage: string | null
          id: string
          note: string
          opportunity_id: string
          owner_user_id: string
          request_id: string
          to_stage: string
        }
        Insert: {
          action: string
          channel?: string | null
          contacted_on?: string | null
          created_at?: string
          from_stage?: string | null
          id?: string
          note?: string
          opportunity_id: string
          owner_user_id: string
          request_id: string
          to_stage: string
        }
        Update: {
          action?: string
          channel?: string | null
          contacted_on?: string | null
          created_at?: string
          from_stage?: string | null
          id?: string
          note?: string
          opportunity_id?: string
          owner_user_id?: string
          request_id?: string
          to_stage?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_activities_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_owner_user_id_request_id_fkey"
            columns: ["owner_user_id", "request_id"]
            isOneToOne: true
            referencedRelation: "crm_operations"
            referencedColumns: ["owner_user_id", "request_id"]
          },
        ]
      }
      crm_follow_up_clock_runs: {
        Row: {
          finished_at: string | null
          id: number
          owner_user_id: string
          result: Json
          started_at: string
          status: string
        }
        Insert: {
          finished_at?: string | null
          id?: never
          owner_user_id: string
          result?: Json
          started_at?: string
          status: string
        }
        Update: {
          finished_at?: string | null
          id?: never
          owner_user_id?: string
          result?: Json
          started_at?: string
          status?: string
        }
        Relationships: []
      }
      crm_follow_up_events: {
        Row: {
          created_at: string
          detail: string
          event: string
          id: number
          owner_user_id: string
          queue_id: string
        }
        Insert: {
          created_at?: string
          detail?: string
          event: string
          id?: number
          owner_user_id: string
          queue_id: string
        }
        Update: {
          created_at?: string
          detail?: string
          event?: string
          id?: number
          owner_user_id?: string
          queue_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_follow_up_events_queue_id_fkey"
            columns: ["queue_id"]
            isOneToOne: false
            referencedRelation: "crm_follow_up_queue"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_follow_up_queue: {
        Row: {
          attempt: number
          base_at: string
          body: string
          conversation_id: string
          created_at: string
          due_at: string
          follow_up_type: string
          id: string
          image_path: string
          opportunity_id: string
          owner_user_id: string
          provider_message_id: string
          reason: string
          send_mode: string
          sent_at: string | null
          status: string
          template_name: string
          tries: number
          updated_at: string
        }
        Insert: {
          attempt?: number
          base_at: string
          body?: string
          conversation_id: string
          created_at?: string
          due_at: string
          follow_up_type?: string
          id?: string
          image_path?: string
          opportunity_id: string
          owner_user_id: string
          provider_message_id?: string
          reason?: string
          send_mode?: string
          sent_at?: string | null
          status?: string
          template_name?: string
          tries?: number
          updated_at?: string
        }
        Update: {
          attempt?: number
          base_at?: string
          body?: string
          conversation_id?: string
          created_at?: string
          due_at?: string
          follow_up_type?: string
          id?: string
          image_path?: string
          opportunity_id?: string
          owner_user_id?: string
          provider_message_id?: string
          reason?: string
          send_mode?: string
          sent_at?: string | null
          status?: string
          template_name?: string
          tries?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_follow_up_queue_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "crm_whatsapp_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_follow_up_queue_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_follow_up_rules: {
        Row: {
          a1_day: number
          a2_day: number
          a2_enabled: boolean
          b1_day: number
          b2_day: number
          b2_enabled: boolean
          created_at: string
          dry_run: boolean
          enabled: boolean
          enroll_after: string | null
          image_path: string
          message_a: string
          message_a2: string
          message_b: string
          message_b2: string
          owner_user_id: string
          template_a: string
          template_a2: string
          template_b: string
          template_b2: string
          updated_at: string
          window_end_hour: number
          window_start_hour: number
        }
        Insert: {
          a1_day?: number
          a2_day?: number
          a2_enabled?: boolean
          b1_day?: number
          b2_day?: number
          b2_enabled?: boolean
          created_at?: string
          dry_run?: boolean
          enabled?: boolean
          enroll_after?: string | null
          image_path?: string
          message_a?: string
          message_a2?: string
          message_b?: string
          message_b2?: string
          owner_user_id?: string
          template_a?: string
          template_a2?: string
          template_b?: string
          template_b2?: string
          updated_at?: string
          window_end_hour?: number
          window_start_hour?: number
        }
        Update: {
          a1_day?: number
          a2_day?: number
          a2_enabled?: boolean
          b1_day?: number
          b2_day?: number
          b2_enabled?: boolean
          created_at?: string
          dry_run?: boolean
          enabled?: boolean
          enroll_after?: string | null
          image_path?: string
          message_a?: string
          message_a2?: string
          message_b?: string
          message_b2?: string
          owner_user_id?: string
          template_a?: string
          template_a2?: string
          template_b?: string
          template_b2?: string
          updated_at?: string
          window_end_hour?: number
          window_start_hour?: number
        }
        Relationships: []
      }
      crm_follow_up_selections: {
        Row: {
          conversation_id: string
          owner_user_id: string
          selected_at: string
        }
        Insert: {
          conversation_id: string
          owner_user_id?: string
          selected_at?: string
        }
        Update: {
          conversation_id?: string
          owner_user_id?: string
          selected_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_follow_up_selections_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: true
            referencedRelation: "crm_whatsapp_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_lead_labels: {
        Row: {
          auto_label: string
          conversation_id: string
          follow_up_paused: boolean
          manual_label: string | null
          owner_user_id: string
          priority_at: string | null
          reason: string
          updated_at: string
        }
        Insert: {
          auto_label?: string
          conversation_id: string
          follow_up_paused?: boolean
          manual_label?: string | null
          owner_user_id?: string
          priority_at?: string | null
          reason?: string
          updated_at?: string
        }
        Update: {
          auto_label?: string
          conversation_id?: string
          follow_up_paused?: boolean
          manual_label?: string | null
          owner_user_id?: string
          priority_at?: string | null
          reason?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_lead_labels_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: true
            referencedRelation: "crm_whatsapp_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_operations: {
        Row: {
          created_at: string
          opportunity_id: string
          owner_user_id: string
          payload: Json
          request_id: string
          result: Json | null
        }
        Insert: {
          created_at?: string
          opportunity_id: string
          owner_user_id: string
          payload: Json
          request_id: string
          result?: Json | null
        }
        Update: {
          created_at?: string
          opportunity_id?: string
          owner_user_id?: string
          payload?: Json
          request_id?: string
          result?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_operations_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_opportunities: {
        Row: {
          ad_name: string
          amount: number | null
          archived: boolean
          artwork: string
          city: string
          client_id: string | null
          closed_on: string | null
          confirmation_note: string
          contact_name: string
          created_at: string
          deposit_amount: number
          deposit_on: string | null
          finish: string
          id: string
          last_contact_on: string | null
          lost_reason: string
          next_action: string
          next_follow_up: string | null
          notes: string
          owner_user_id: string
          phone: string
          priority: string
          source: string
          stage: string
          updated_at: string
          version: number
        }
        Insert: {
          ad_name?: string
          amount?: number | null
          archived?: boolean
          artwork: string
          city?: string
          client_id?: string | null
          closed_on?: string | null
          confirmation_note?: string
          contact_name: string
          created_at?: string
          deposit_amount?: number
          deposit_on?: string | null
          finish?: string
          id?: string
          last_contact_on?: string | null
          lost_reason?: string
          next_action?: string
          next_follow_up?: string | null
          notes?: string
          owner_user_id?: string
          phone?: string
          priority?: string
          source?: string
          stage?: string
          updated_at?: string
          version?: number
        }
        Update: {
          ad_name?: string
          amount?: number | null
          archived?: boolean
          artwork?: string
          city?: string
          client_id?: string | null
          closed_on?: string | null
          confirmation_note?: string
          contact_name?: string
          created_at?: string
          deposit_amount?: number
          deposit_on?: string | null
          finish?: string
          id?: string
          last_contact_on?: string | null
          lost_reason?: string
          next_action?: string
          next_follow_up?: string | null
          notes?: string
          owner_user_id?: string
          phone?: string
          priority?: string
          source?: string
          stage?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_opportunities_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_whatsapp_conversations: {
        Row: {
          awaiting_piece: boolean
          created_at: string
          customer_id: string
          handoff_reason: string
          id: string
          latest_at: string
          medallion_explained: boolean
          mode: string
          name: string
          needs_attention: boolean
          opportunity_id: string
          original_ad_id: string | null
          owner_user_id: string
          phone_number_id: string
          requested_piece: string | null
          version: number
        }
        Insert: {
          awaiting_piece?: boolean
          created_at?: string
          customer_id: string
          handoff_reason?: string
          id?: string
          latest_at: string
          medallion_explained?: boolean
          mode: string
          name?: string
          needs_attention?: boolean
          opportunity_id: string
          original_ad_id?: string | null
          owner_user_id: string
          phone_number_id: string
          requested_piece?: string | null
          version?: number
        }
        Update: {
          awaiting_piece?: boolean
          created_at?: string
          customer_id?: string
          handoff_reason?: string
          id?: string
          latest_at?: string
          medallion_explained?: boolean
          mode?: string
          name?: string
          needs_attention?: boolean
          opportunity_id?: string
          original_ad_id?: string | null
          owner_user_id?: string
          phone_number_id?: string
          requested_piece?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_whatsapp_conversations_opportunity_id_fkey"
            columns: ["opportunity_id"]
            isOneToOne: false
            referencedRelation: "crm_opportunities"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_whatsapp_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          kind: string
          occurred_at: string
          owner_user_id: string
          phone_number_id: string
          provider_id: string
        }
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          kind: string
          occurred_at: string
          owner_user_id: string
          phone_number_id: string
          provider_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          kind?: string
          occurred_at?: string
          owner_user_id?: string
          phone_number_id?: string
          provider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_whatsapp_messages_conversation_id_owner_user_id_fkey"
            columns: ["conversation_id", "owner_user_id"]
            isOneToOne: false
            referencedRelation: "crm_whatsapp_conversations"
            referencedColumns: ["id", "owner_user_id"]
          },
        ]
      }
      crm_whatsapp_outbox: {
        Row: {
          approved_at: string | null
          body: string
          conversation_id: string
          created_at: string
          id: string
          inbound_message_id: string
          kind: string
          owner_user_id: string
          policy_version: string
          provider_id: string | null
          reviewed_at: string | null
          status: string
        }
        Insert: {
          approved_at?: string | null
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          inbound_message_id: string
          kind: string
          owner_user_id: string
          policy_version: string
          provider_id?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Update: {
          approved_at?: string | null
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          inbound_message_id?: string
          kind?: string
          owner_user_id?: string
          policy_version?: string
          provider_id?: string | null
          reviewed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_whatsapp_outbox_conversation_id_owner_user_id_fkey"
            columns: ["conversation_id", "owner_user_id"]
            isOneToOne: false
            referencedRelation: "crm_whatsapp_conversations"
            referencedColumns: ["id", "owner_user_id"]
          },
          {
            foreignKeyName: "crm_whatsapp_outbox_inbound_message_id_owner_user_id_fkey"
            columns: ["inbound_message_id", "owner_user_id"]
            isOneToOne: false
            referencedRelation: "crm_whatsapp_messages"
            referencedColumns: ["id", "owner_user_id"]
          },
        ]
      }
      customer_payments: {
        Row: {
          amount: number
          code: string | null
          created_at: string
          date: string
          id: string
          method: string
          note: string
          owner_user_id: string
          project_id: string
        }
        Insert: {
          amount: number
          code?: string | null
          created_at?: string
          date?: string
          id?: string
          method?: string
          note?: string
          owner_user_id?: string
          project_id: string
        }
        Update: {
          amount?: number
          code?: string | null
          created_at?: string
          date?: string
          id?: string
          method?: string
          note?: string
          owner_user_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_payments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      delivery_records: {
        Row: {
          carrier: string
          created_at: string
          date: string | null
          doc_delivery_note: boolean
          doc_originality: boolean
          doc_warranty: boolean
          has_warranty: boolean
          id: string
          location: string
          method: string
          notes: string
          owner_user_id: string
          photos: Json
          project_id: string
          received_by: string
          updated_at: string
          warranty_months: number
        }
        Insert: {
          carrier?: string
          created_at?: string
          date?: string | null
          doc_delivery_note?: boolean
          doc_originality?: boolean
          doc_warranty?: boolean
          has_warranty?: boolean
          id?: string
          location?: string
          method?: string
          notes?: string
          owner_user_id?: string
          photos?: Json
          project_id: string
          received_by?: string
          updated_at?: string
          warranty_months?: number
        }
        Update: {
          carrier?: string
          created_at?: string
          date?: string | null
          doc_delivery_note?: boolean
          doc_originality?: boolean
          doc_warranty?: boolean
          has_warranty?: boolean
          id?: string
          location?: string
          method?: string
          notes?: string
          owner_user_id?: string
          photos?: Json
          project_id?: string
          received_by?: string
          updated_at?: string
          warranty_months?: number
        }
        Relationships: [
          {
            foreignKeyName: "delivery_records_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      document_dossiers: {
        Row: {
          category: string
          client_id: string | null
          created_at: string
          id: string
          metadata: Json
          owner_user_id: string
          person_name: string
          privacy: string
          project_id: string | null
          supplier_id: string | null
          title: string
          updated_at: string
        }
        Insert: {
          category: string
          client_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          owner_user_id?: string
          person_name?: string
          privacy?: string
          project_id?: string | null
          supplier_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          category?: string
          client_id?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          owner_user_id?: string
          person_name?: string
          privacy?: string
          project_id?: string | null
          supplier_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_dossiers_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_dossiers_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_dossiers_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          amount: number | null
          category: string
          client_id: string | null
          created_at: string
          deleted_at: string | null
          document_date: string | null
          document_type: string
          dossier_id: string | null
          id: string
          indexing_status: string
          metadata: Json
          mime_type: string
          original_name: string
          owner_user_id: string
          path: string | null
          person_name: string
          privacy: string
          project_id: string | null
          size_bytes: number
          supplier_id: string | null
          title: string
          updated_at: string
          use_in_ai: boolean
        }
        Insert: {
          amount?: number | null
          category: string
          client_id?: string | null
          created_at?: string
          deleted_at?: string | null
          document_date?: string | null
          document_type?: string
          dossier_id?: string | null
          id?: string
          indexing_status?: string
          metadata?: Json
          mime_type?: string
          original_name?: string
          owner_user_id?: string
          path?: string | null
          person_name?: string
          privacy?: string
          project_id?: string | null
          size_bytes?: number
          supplier_id?: string | null
          title: string
          updated_at?: string
          use_in_ai?: boolean
        }
        Update: {
          amount?: number | null
          category?: string
          client_id?: string | null
          created_at?: string
          deleted_at?: string | null
          document_date?: string | null
          document_type?: string
          dossier_id?: string | null
          id?: string
          indexing_status?: string
          metadata?: Json
          mime_type?: string
          original_name?: string
          owner_user_id?: string
          path?: string | null
          person_name?: string
          privacy?: string
          project_id?: string | null
          size_bytes?: number
          supplier_id?: string | null
          title?: string
          updated_at?: string
          use_in_ai?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "documents_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_dossier_id_fkey"
            columns: ["dossier_id"]
            isOneToOne: false
            referencedRelation: "document_dossiers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      historical_commissions: {
        Row: {
          client_id: string | null
          client_reference: string
          created_at: string
          generated_on: string
          id: string
          notes: string
          opening_paid: number
          owner_user_id: string
          project_id: string | null
          seller_id: string
          total: number
          work_reference: string
        }
        Insert: {
          client_id?: string | null
          client_reference?: string
          created_at?: string
          generated_on: string
          id?: string
          notes?: string
          opening_paid?: number
          owner_user_id?: string
          project_id?: string | null
          seller_id: string
          total: number
          work_reference?: string
        }
        Update: {
          client_id?: string | null
          client_reference?: string
          created_at?: string
          generated_on?: string
          id?: string
          notes?: string
          opening_paid?: number
          owner_user_id?: string
          project_id?: string | null
          seller_id?: string
          total?: number
          work_reference?: string
        }
        Relationships: [
          {
            foreignKeyName: "historical_commissions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historical_commissions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historical_commissions_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          created_at: string
          date: string
          id: string
          material_id: string
          note: string
          owner_user_id: string
          project_id: string | null
          quantity: number
          type: string
          unit_cost: number | null
        }
        Insert: {
          created_at?: string
          date?: string
          id?: string
          material_id: string
          note?: string
          owner_user_id?: string
          project_id?: string | null
          quantity: number
          type?: string
          unit_cost?: number | null
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          material_id?: string
          note?: string
          owner_user_id?: string
          project_id?: string | null
          quantity?: number
          type?: string
          unit_cost?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      labor_entries: {
        Row: {
          amount: number
          created_at: string
          date: string
          id: string
          notes: string
          owner_user_id: string
          payable_auto: boolean
          person: string
          production_step_id: string | null
          project_id: string | null
          quantity: number
          rate: number
          role: string
          stage: string
          unit: string
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          date?: string
          id?: string
          notes?: string
          owner_user_id?: string
          payable_auto?: boolean
          person?: string
          production_step_id?: string | null
          project_id?: string | null
          quantity?: number
          rate?: number
          role?: string
          stage?: string
          unit?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          date?: string
          id?: string
          notes?: string
          owner_user_id?: string
          payable_auto?: boolean
          person?: string
          production_step_id?: string | null
          project_id?: string | null
          quantity?: number
          rate?: number
          role?: string
          stage?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "labor_entries_production_step_id_fkey"
            columns: ["production_step_id"]
            isOneToOne: false
            referencedRelation: "production_steps"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "labor_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_audit: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string
          after_data: Json | null
          before_data: Json | null
          created_at: string
          entity: string
          id: string
          owner_user_id: string
          record_id: string
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_id: string
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity: string
          id?: string
          owner_user_id: string
          record_id: string
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity?: string
          id?: string
          owner_user_id?: string
          record_id?: string
        }
        Relationships: []
      }
      loan_payments: {
        Row: {
          created_at: string
          date: string
          id: string
          interest: number
          loan_id: string
          note: string
          owner_user_id: string
          principal: number
        }
        Insert: {
          created_at?: string
          date: string
          id: string
          interest?: number
          loan_id: string
          note?: string
          owner_user_id?: string
          principal: number
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          interest?: number
          loan_id?: string
          note?: string
          owner_user_id?: string
          principal?: number
        }
        Relationships: [
          {
            foreignKeyName: "loan_payments_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
        ]
      }
      loans: {
        Row: {
          concept: string
          created_at: string
          date: string
          direction: string
          due_date: string | null
          id: string
          interest: number
          owner_user_id: string
          person: string
          principal: number
          void_reason: string
          voided: boolean
        }
        Insert: {
          concept?: string
          created_at?: string
          date: string
          direction: string
          due_date?: string | null
          id: string
          interest?: number
          owner_user_id?: string
          person: string
          principal: number
          void_reason?: string
          voided?: boolean
        }
        Update: {
          concept?: string
          created_at?: string
          date?: string
          direction?: string
          due_date?: string | null
          id?: string
          interest?: number
          owner_user_id?: string
          person?: string
          principal?: number
          void_reason?: string
          voided?: boolean
        }
        Relationships: []
      }
      materials: {
        Row: {
          available_qty: number
          created_at: string
          date: string
          id: string
          material: string
          min_stock: number
          owner_user_id: string
          purchased_qty: number
          supplier: string
          unit: string
          unit_cost: number
          updated_at: string
        }
        Insert: {
          available_qty?: number
          created_at?: string
          date?: string
          id?: string
          material: string
          min_stock?: number
          owner_user_id?: string
          purchased_qty?: number
          supplier?: string
          unit?: string
          unit_cost?: number
          updated_at?: string
        }
        Update: {
          available_qty?: number
          created_at?: string
          date?: string
          id?: string
          material?: string
          min_stock?: number
          owner_user_id?: string
          purchased_qty?: number
          supplier?: string
          unit?: string
          unit_cost?: number
          updated_at?: string
        }
        Relationships: []
      }
      meta_agent_budget_requests: {
        Row: {
          consumed_bound_microusd: number | null
          owner_user_id: string
          request_id: string
          reserved_microusd: number
          usage_month: string
        }
        Insert: {
          consumed_bound_microusd?: number | null
          owner_user_id: string
          request_id: string
          reserved_microusd: number
          usage_month: string
        }
        Update: {
          consumed_bound_microusd?: number | null
          owner_user_id?: string
          request_id?: string
          reserved_microusd?: number
          usage_month?: string
        }
        Relationships: []
      }
      meta_agent_monthly_usage: {
        Row: {
          owner_user_id: string
          requests: number
          reserved_microusd: number
          usage_month: string
        }
        Insert: {
          owner_user_id: string
          requests?: number
          reserved_microusd?: number
          usage_month: string
        }
        Update: {
          owner_user_id?: string
          requests?: number
          reserved_microusd?: number
          usage_month?: string
        }
        Relationships: []
      }
      meta_private_runtime: {
        Row: {
          entry_key: string
          expires_at: string
          kind: string
          owner_user_id: string
          payload: Json
        }
        Insert: {
          entry_key: string
          expires_at: string
          kind: string
          owner_user_id: string
          payload: Json
        }
        Update: {
          entry_key?: string
          expires_at?: string
          kind?: string
          owner_user_id?: string
          payload?: Json
        }
        Relationships: []
      }
      molds: {
        Row: {
          copies_made: number
          cost: number
          created_at: string
          estimated_copies: number
          id: string
          image: string
          made_on: string | null
          name: string
          owner_user_id: string
          sculpture: string
          size: string
          status: string
          updated_at: string
        }
        Insert: {
          copies_made?: number
          cost?: number
          created_at?: string
          estimated_copies?: number
          id?: string
          image?: string
          made_on?: string | null
          name: string
          owner_user_id?: string
          sculpture?: string
          size?: string
          status?: string
          updated_at?: string
        }
        Update: {
          copies_made?: number
          cost?: number
          created_at?: string
          estimated_copies?: number
          id?: string
          image?: string
          made_on?: string | null
          name?: string
          owner_user_id?: string
          sculpture?: string
          size?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      notion_connection_owners: {
        Row: {
          connection_id: string
          created_at: string
          data_source_id: string
          database_id: string
          enabled: boolean
          owner_user_id: string
          target_page_id: string
          updated_at: string
          verified_at: string
          writes_approved_at: string | null
        }
        Insert: {
          connection_id: string
          created_at?: string
          data_source_id: string
          database_id: string
          enabled?: boolean
          owner_user_id: string
          target_page_id: string
          updated_at?: string
          verified_at: string
          writes_approved_at?: string | null
        }
        Update: {
          connection_id?: string
          created_at?: string
          data_source_id?: string
          database_id?: string
          enabled?: boolean
          owner_user_id?: string
          target_page_id?: string
          updated_at?: string
          verified_at?: string
          writes_approved_at?: string | null
        }
        Relationships: []
      }
      notion_sync_settings: {
        Row: {
          consent_at: string
          created_at: string
          data_source_id: string
          database_id: string
          owner_user_id: string
          status_type: string
          target_title: string
          updated_at: string
        }
        Insert: {
          consent_at: string
          created_at?: string
          data_source_id: string
          database_id: string
          owner_user_id?: string
          status_type?: string
          target_title?: string
          updated_at?: string
        }
        Update: {
          consent_at?: string
          created_at?: string
          data_source_id?: string
          database_id?: string
          owner_user_id?: string
          status_type?: string
          target_title?: string
          updated_at?: string
        }
        Relationships: []
      }
      notion_task_links: {
        Row: {
          connection_id: string
          created_at: string
          data_source_id: string
          lock_id: string | null
          locked_until: string | null
          note_id: string
          owner_user_id: string
          page_id: string | null
          remote_edited_at: string | null
          state: string
          synced_at: string | null
          synced_hash: string | null
          updated_at: string
          url: string | null
        }
        Insert: {
          connection_id: string
          created_at?: string
          data_source_id: string
          lock_id?: string | null
          locked_until?: string | null
          note_id: string
          owner_user_id: string
          page_id?: string | null
          remote_edited_at?: string | null
          state?: string
          synced_at?: string | null
          synced_hash?: string | null
          updated_at?: string
          url?: string | null
        }
        Update: {
          connection_id?: string
          created_at?: string
          data_source_id?: string
          lock_id?: string | null
          locked_until?: string | null
          note_id?: string
          owner_user_id?: string
          page_id?: string | null
          remote_edited_at?: string | null
          state?: string
          synced_at?: string | null
          synced_hash?: string | null
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notion_task_links_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "notion_connection_owners"
            referencedColumns: ["connection_id"]
          },
          {
            foreignKeyName: "notion_task_links_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: true
            referencedRelation: "work_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      production_steps: {
        Row: {
          created_at: string
          definitive: boolean | null
          description: string
          done_date: string | null
          estimated_cost: number
          id: string
          mandatory: boolean | null
          materials: string
          name: string
          notes: string
          owner_user_id: string
          planned_date: string | null
          progress_percent: number | null
          project_id: string
          responsible: string
          start_date: string | null
          status: string
          step_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          definitive?: boolean | null
          description?: string
          done_date?: string | null
          estimated_cost?: number
          id?: string
          mandatory?: boolean | null
          materials?: string
          name: string
          notes?: string
          owner_user_id?: string
          planned_date?: string | null
          progress_percent?: number | null
          project_id: string
          responsible?: string
          start_date?: string | null
          status?: string
          step_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          definitive?: boolean | null
          description?: string
          done_date?: string | null
          estimated_cost?: number
          id?: string
          mandatory?: boolean | null
          materials?: string
          name?: string
          notes?: string
          owner_user_id?: string
          planned_date?: string | null
          progress_percent?: number | null
          project_id?: string
          responsible?: string
          start_date?: string | null
          status?: string
          step_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_steps_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          currency: string
          display_name: string | null
          email: string | null
          id: string
          indirect_percent: number
          updated_at: string
          valverde_multiplier: number
          workshop_name: string
        }
        Insert: {
          created_at?: string
          currency?: string
          display_name?: string | null
          email?: string | null
          id: string
          indirect_percent?: number
          updated_at?: string
          valverde_multiplier?: number
          workshop_name?: string
        }
        Update: {
          created_at?: string
          currency?: string
          display_name?: string | null
          email?: string | null
          id?: string
          indirect_percent?: number
          updated_at?: string
          valverde_multiplier?: number
          workshop_name?: string
        }
        Relationships: []
      }
      project_audit: {
        Row: {
          action: string
          after_data: Json | null
          before_data: Json | null
          created_at: string
          id: string
          owner_user_id: string
          project_id: string
        }
        Insert: {
          action: string
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          id?: string
          owner_user_id?: string
          project_id: string
        }
        Update: {
          action?: string
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          id?: string
          owner_user_id?: string
          project_id?: string
        }
        Relationships: []
      }
      project_files: {
        Row: {
          created_at: string
          date: string
          id: string
          kind: string
          name: string
          owner_user_id: string
          project_id: string
          storage_path: string | null
        }
        Insert: {
          created_at?: string
          date?: string
          id?: string
          kind?: string
          name: string
          owner_user_id?: string
          project_id: string
          storage_path?: string | null
        }
        Update: {
          created_at?: string
          date?: string
          id?: string
          kind?: string
          name?: string
          owner_user_id?: string
          project_id?: string
          storage_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_sketches: {
        Row: {
          acceptance: string | null
          approved_at: string | null
          client_id: string | null
          created_at: string
          evidence_document_id: string | null
          evidence_photo_id: string | null
          id: string
          owner_user_id: string
          photo_id: string
          project_id: string
          version: number
        }
        Insert: {
          acceptance?: string | null
          approved_at?: string | null
          client_id?: string | null
          created_at?: string
          evidence_document_id?: string | null
          evidence_photo_id?: string | null
          id?: string
          owner_user_id?: string
          photo_id: string
          project_id: string
          version: number
        }
        Update: {
          acceptance?: string | null
          approved_at?: string | null
          client_id?: string | null
          created_at?: string
          evidence_document_id?: string | null
          evidence_photo_id?: string | null
          id?: string
          owner_user_id?: string
          photo_id?: string
          project_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_sketches_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_sketches_evidence_document_id_fkey"
            columns: ["evidence_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_sketches_evidence_photo_id_fkey"
            columns: ["evidence_photo_id"]
            isOneToOne: false
            referencedRelation: "work_photos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_sketches_photo_id_fkey"
            columns: ["photo_id"]
            isOneToOne: false
            referencedRelation: "work_photos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_sketches_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          advance: number
          client_id: string | null
          code: string | null
          commission_basis: string
          commission_rate: number
          created_at: string
          critical_documents: Json
          dimensions: string | null
          due_date: string | null
          estimated_cost: number
          id: string
          image: string
          mold_id: string | null
          name: string
          notes: string
          owner_user_id: string
          phase: string
          price: number
          project_kind: string | null
          promised_date: string | null
          quality_checks: Json
          quote_id: string | null
          sale_method: string | null
          sales_origin: string | null
          sales_origin_detail: string | null
          seller_id: string | null
          sketch_justification: string
          sketch_requirement: string | null
          start_date: string | null
          status: string
          updated_at: string
          work_type: string
        }
        Insert: {
          advance?: number
          client_id?: string | null
          code?: string | null
          commission_basis?: string
          commission_rate?: number
          created_at?: string
          critical_documents?: Json
          dimensions?: string | null
          due_date?: string | null
          estimated_cost?: number
          id?: string
          image?: string
          mold_id?: string | null
          name: string
          notes?: string
          owner_user_id?: string
          phase?: string
          price?: number
          project_kind?: string | null
          promised_date?: string | null
          quality_checks?: Json
          quote_id?: string | null
          sale_method?: string | null
          sales_origin?: string | null
          sales_origin_detail?: string | null
          seller_id?: string | null
          sketch_justification?: string
          sketch_requirement?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
          work_type?: string
        }
        Update: {
          advance?: number
          client_id?: string | null
          code?: string | null
          commission_basis?: string
          commission_rate?: number
          created_at?: string
          critical_documents?: Json
          dimensions?: string | null
          due_date?: string | null
          estimated_cost?: number
          id?: string
          image?: string
          mold_id?: string | null
          name?: string
          notes?: string
          owner_user_id?: string
          phase?: string
          price?: number
          project_kind?: string | null
          promised_date?: string | null
          quality_checks?: Json
          quote_id?: string | null
          sale_method?: string | null
          sales_origin?: string | null
          sales_origin_detail?: string | null
          seller_id?: string | null
          sketch_justification?: string
          sketch_requirement?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
          work_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_mold_id_fkey"
            columns: ["mold_id"]
            isOneToOne: false
            referencedRelation: "molds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_cost_items: {
        Row: {
          concept: string
          created_at: string
          id: string
          kind: string
          owner_user_id: string
          quantity: number
          quote_id: string
          total: number
          unit: string
          unit_cost: number
        }
        Insert: {
          concept?: string
          created_at?: string
          id?: string
          kind?: string
          owner_user_id?: string
          quantity?: number
          quote_id: string
          total?: number
          unit?: string
          unit_cost?: number
        }
        Update: {
          concept?: string
          created_at?: string
          id?: string
          kind?: string
          owner_user_id?: string
          quantity?: number
          quote_id?: string
          total?: number
          unit?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_cost_items_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          advance_percent: number
          client_id: string | null
          code: string | null
          commission_percent: number
          created_at: string
          date: string
          description: string
          dimensions: string | null
          id: string
          indirect_percent: number
          labor_cost: number
          manual_price: number | null
          materials_cost: number
          mold_cost: number
          multiplier: number
          other_cost: number
          owner_user_id: string
          project_id: string | null
          sales_origin: string | null
          sales_origin_detail: string | null
          seller_id: string | null
          status: string
          updated_at: string
          work_name: string
          work_type: string
        }
        Insert: {
          advance_percent?: number
          client_id?: string | null
          code?: string | null
          commission_percent?: number
          created_at?: string
          date?: string
          description?: string
          dimensions?: string | null
          id?: string
          indirect_percent?: number
          labor_cost?: number
          manual_price?: number | null
          materials_cost?: number
          mold_cost?: number
          multiplier?: number
          other_cost?: number
          owner_user_id?: string
          project_id?: string | null
          sales_origin?: string | null
          sales_origin_detail?: string | null
          seller_id?: string | null
          status?: string
          updated_at?: string
          work_name?: string
          work_type?: string
        }
        Update: {
          advance_percent?: number
          client_id?: string | null
          code?: string | null
          commission_percent?: number
          created_at?: string
          date?: string
          description?: string
          dimensions?: string | null
          id?: string
          indirect_percent?: number
          labor_cost?: number
          manual_price?: number | null
          materials_cost?: number
          mold_cost?: number
          multiplier?: number
          other_cost?: number
          owner_user_id?: string
          project_id?: string | null
          sales_origin?: string | null
          sales_origin_detail?: string | null
          seller_id?: string | null
          status?: string
          updated_at?: string
          work_name?: string
          work_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "quotes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_project_fk"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_command_receipts: {
        Row: {
          owner_user_id: string
          payload: Json
          project_id: string
          request_id: string
        }
        Insert: {
          owner_user_id: string
          payload: Json
          project_id: string
          request_id: string
        }
        Update: {
          owner_user_id?: string
          payload?: Json
          project_id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_command_receipts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_dates: {
        Row: {
          owner_user_id: string
          project_id: string
          sale_date: string
          updated_at: string
        }
        Insert: {
          owner_user_id?: string
          project_id: string
          sale_date: string
          updated_at?: string
        }
        Update: {
          owner_user_id?: string
          project_id?: string
          sale_date?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_dates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_period_targets: {
        Row: {
          amount: number
          date_from: string
          date_to: string
          owner_user_id: string
          updated_at: string
        }
        Insert: {
          amount: number
          date_from: string
          date_to: string
          owner_user_id?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          date_from?: string
          date_to?: string
          owner_user_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      sales_planning_audit: {
        Row: {
          action: string
          actor_email: string | null
          actor_id: string
          after_data: Json | null
          before_data: Json | null
          created_at: string
          entity: string
          id: string
          owner_user_id: string
        }
        Insert: {
          action: string
          actor_email?: string | null
          actor_id: string
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity: string
          id?: string
          owner_user_id: string
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_id?: string
          after_data?: Json | null
          before_data?: Json | null
          created_at?: string
          entity?: string
          id?: string
          owner_user_id?: string
        }
        Relationships: []
      }
      sales_targets: {
        Row: {
          amount: number
          month: string
          owner_user_id: string
          updated_at: string
        }
        Insert: {
          amount: number
          month: string
          owner_user_id?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          month?: string
          owner_user_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      sellers: {
        Row: {
          commission_rate: number
          created_at: string
          id: string
          name: string
          notes: string
          owner_user_id: string
          phone: string
          role: string
          updated_at: string
        }
        Insert: {
          commission_rate?: number
          created_at?: string
          id?: string
          name: string
          notes?: string
          owner_user_id?: string
          phone?: string
          role?: string
          updated_at?: string
        }
        Update: {
          commission_rate?: number
          created_at?: string
          id?: string
          name?: string
          notes?: string
          owner_user_id?: string
          phone?: string
          role?: string
          updated_at?: string
        }
        Relationships: []
      }
      supplier_payment_audit: {
        Row: {
          action: string
          after_data: Json
          before_data: Json
          created_at: string
          entry_id: string | null
          id: string
          owner_user_id: string
          purchase_id: string
          reason: string
        }
        Insert: {
          action: string
          after_data: Json
          before_data: Json
          created_at?: string
          entry_id?: string | null
          id?: string
          owner_user_id?: string
          purchase_id: string
          reason: string
        }
        Update: {
          action?: string
          after_data?: Json
          before_data?: Json
          created_at?: string
          entry_id?: string | null
          id?: string
          owner_user_id?: string
          purchase_id?: string
          reason?: string
        }
        Relationships: []
      }
      supplier_payment_entries: {
        Row: {
          amount: number
          corrected_amount: number | null
          created_at: string
          id: string
          kind: string
          note: string
          owner_user_id: string
          payment_date: string | null
          purchase_id: string
        }
        Insert: {
          amount: number
          corrected_amount?: number | null
          created_at?: string
          id?: string
          kind: string
          note?: string
          owner_user_id?: string
          payment_date?: string | null
          purchase_id: string
        }
        Update: {
          amount?: number
          corrected_amount?: number | null
          created_at?: string
          id?: string
          kind?: string
          note?: string
          owner_user_id?: string
          payment_date?: string | null
          purchase_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_payment_entries_purchase_id_fkey"
            columns: ["purchase_id"]
            isOneToOne: false
            referencedRelation: "supplier_purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_purchases: {
        Row: {
          cancellation_reason: string
          cancelled_at: string | null
          code: string | null
          concept: string
          created_at: string
          date: string
          due_date: string | null
          id: string
          notes: string
          owner_user_id: string
          paid: number
          project_id: string | null
          source_cost_id: string | null
          source_labor_id: string | null
          supplier_id: string | null
          total: number
          updated_at: string
        }
        Insert: {
          cancellation_reason?: string
          cancelled_at?: string | null
          code?: string | null
          concept?: string
          created_at?: string
          date?: string
          due_date?: string | null
          id?: string
          notes?: string
          owner_user_id?: string
          paid?: number
          project_id?: string | null
          source_cost_id?: string | null
          source_labor_id?: string | null
          supplier_id?: string | null
          total?: number
          updated_at?: string
        }
        Update: {
          cancellation_reason?: string
          cancelled_at?: string | null
          code?: string | null
          concept?: string
          created_at?: string
          date?: string
          due_date?: string | null
          id?: string
          notes?: string
          owner_user_id?: string
          paid?: number
          project_id?: string | null
          source_cost_id?: string | null
          source_labor_id?: string | null
          supplier_id?: string | null
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_purchases_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_purchases_source_cost_id_fkey"
            columns: ["source_cost_id"]
            isOneToOne: false
            referencedRelation: "cost_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_purchases_source_labor_id_fkey"
            columns: ["source_labor_id"]
            isOneToOne: false
            referencedRelation: "labor_entries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_purchases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          code: string | null
          company: string
          created_at: string
          id: string
          name: string
          notes: string
          owner_user_id: string
          phone: string
          supplies: string
          updated_at: string
        }
        Insert: {
          code?: string | null
          company?: string
          created_at?: string
          id?: string
          name: string
          notes?: string
          owner_user_id?: string
          phone?: string
          supplies?: string
          updated_at?: string
        }
        Update: {
          code?: string | null
          company?: string
          created_at?: string
          id?: string
          name?: string
          notes?: string
          owner_user_id?: string
          phone?: string
          supplies?: string
          updated_at?: string
        }
        Relationships: []
      }
      tech_sheets: {
        Row: {
          average_cost: number
          created_at: string
          finishing: string
          id: string
          items: Json
          name: string
          owner_user_id: string
          produced_count: number
          size: string
          updated_at: string
          work_days: number
          work_type: string
        }
        Insert: {
          average_cost?: number
          created_at?: string
          finishing?: string
          id?: string
          items?: Json
          name: string
          owner_user_id?: string
          produced_count?: number
          size?: string
          updated_at?: string
          work_days?: number
          work_type?: string
        }
        Update: {
          average_cost?: number
          created_at?: string
          finishing?: string
          id?: string
          items?: Json
          name?: string
          owner_user_id?: string
          produced_count?: number
          size?: string
          updated_at?: string
          work_days?: number
          work_type?: string
        }
        Relationships: []
      }
      valverde_knowledge: {
        Row: {
          author: string
          category: string
          content: string
          context: string
          created_at: string
          id: string
          knowledge_date: string
          owner_user_id: string
          source: string
          status: string
          tags: string[]
          title: string
          updated_at: string
        }
        Insert: {
          author?: string
          category: string
          content: string
          context?: string
          created_at?: string
          id?: string
          knowledge_date?: string
          owner_user_id?: string
          source?: string
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          author?: string
          category?: string
          content?: string
          context?: string
          created_at?: string
          id?: string
          knowledge_date?: string
          owner_user_id?: string
          source?: string
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      voice_command_receipts: {
        Row: {
          created_at: string
          fingerprint: string
          owner_user_id: string
          payload: Json
          request_id: string
          result_id: string
        }
        Insert: {
          created_at?: string
          fingerprint: string
          owner_user_id: string
          payload: Json
          request_id: string
          result_id: string
        }
        Update: {
          created_at?: string
          fingerprint?: string
          owner_user_id?: string
          payload?: Json
          request_id?: string
          result_id?: string
        }
        Relationships: []
      }
      work_note_attachments: {
        Row: {
          content_hash: string
          created_at: string
          id: string
          mime_type: string
          note_id: string
          original_name: string
          owner_user_id: string
          path: string
          size_bytes: number
        }
        Insert: {
          content_hash: string
          created_at?: string
          id?: string
          mime_type: string
          note_id: string
          original_name: string
          owner_user_id?: string
          path: string
          size_bytes: number
        }
        Update: {
          content_hash?: string
          created_at?: string
          id?: string
          mime_type?: string
          note_id?: string
          original_name?: string
          owner_user_id?: string
          path?: string
          size_bytes?: number
        }
        Relationships: [
          {
            foreignKeyName: "work_note_attachments_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "work_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      work_notes: {
        Row: {
          archived: boolean
          client_id: string | null
          completed: boolean
          content: string
          created_at: string
          deleted_at: string | null
          due_date: string | null
          id: string
          kind: string
          notion_conflict: Json | null
          notion_page_id: string | null
          notion_remote_edited_at: string | null
          notion_sync_enabled: boolean
          notion_sync_error: string | null
          notion_synced_at: string | null
          notion_synced_hash: string | null
          notion_url: string | null
          owner_user_id: string
          priority: string | null
          project_id: string | null
          status: string | null
          title: string
          updated_at: string
        }
        Insert: {
          archived?: boolean
          client_id?: string | null
          completed?: boolean
          content?: string
          created_at?: string
          deleted_at?: string | null
          due_date?: string | null
          id?: string
          kind?: string
          notion_conflict?: Json | null
          notion_page_id?: string | null
          notion_remote_edited_at?: string | null
          notion_sync_enabled?: boolean
          notion_sync_error?: string | null
          notion_synced_at?: string | null
          notion_synced_hash?: string | null
          notion_url?: string | null
          owner_user_id?: string
          priority?: string | null
          project_id?: string | null
          status?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          archived?: boolean
          client_id?: string | null
          completed?: boolean
          content?: string
          created_at?: string
          deleted_at?: string | null
          due_date?: string | null
          id?: string
          kind?: string
          notion_conflict?: Json | null
          notion_page_id?: string | null
          notion_remote_edited_at?: string | null
          notion_sync_enabled?: boolean
          notion_sync_error?: string | null
          notion_synced_at?: string | null
          notion_synced_hash?: string | null
          notion_url?: string | null
          owner_user_id?: string
          priority?: string | null
          project_id?: string | null
          status?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_notes_client_fk"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_notes_project_fk"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      work_photos: {
        Row: {
          category: string
          content_hash: string | null
          created_at: string
          deleted_at: string | null
          description: string
          entity_id: string
          entity_kind: string
          id: string
          is_primary: boolean
          original_name: string
          owner_user_id: string
          path: string
          photo_date: string
          updated_at: string
        }
        Insert: {
          category?: string
          content_hash?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string
          entity_id: string
          entity_kind: string
          id?: string
          is_primary?: boolean
          original_name: string
          owner_user_id?: string
          path: string
          photo_date?: string
          updated_at?: string
        }
        Update: {
          category?: string
          content_hash?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string
          entity_id?: string
          entity_kind?: string
          id?: string
          is_primary?: boolean
          original_name?: string
          owner_user_id?: string
          path?: string
          photo_date?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cancel_supplier_account: {
        Args: {
          p_expected_paid: number
          p_expected_total: number
          p_id: string
          p_reason: string
        }
        Returns: undefined
      }
      claim_notion_task: {
        Args: { p_connection: string; p_lock: string; p_note: string }
        Returns: {
          connection_id: string
          created_at: string
          data_source_id: string
          lock_id: string | null
          locked_until: string | null
          note_id: string
          owner_user_id: string
          page_id: string | null
          remote_edited_at: string | null
          state: string
          synced_at: string | null
          synced_hash: string | null
          updated_at: string
          url: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "notion_task_links"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_notion_task_server: {
        Args: {
          p_connection: string
          p_lock: string
          p_note: string
          p_owner: string
        }
        Returns: {
          connection_id: string
          created_at: string
          data_source_id: string
          lock_id: string | null
          locked_until: string | null
          note_id: string
          owner_user_id: string
          page_id: string | null
          remote_edited_at: string | null
          state: string
          synced_at: string | null
          synced_hash: string | null
          updated_at: string
          url: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "notion_task_links"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      commercial_mail_runtime: {
        Args: {
          p_key?: string
          p_operation: string
          p_owner?: string
          p_payload?: Json
        }
        Returns: Json
      }
      confirm_voice_command: {
        Args: { p_confirmed?: boolean; p_payload: Json; p_request: string }
        Returns: string
      }
      convert_quote_to_project: {
        Args: { p_expected_quote: Json; p_project: Json; p_steps: Json }
        Returns: string
      }
      correct_supplier_entry: {
        Args: {
          p_amount: number
          p_expected: number
          p_id: string
          p_reason: string
        }
        Returns: undefined
      }
      crm_client_for_phone: {
        Args: {
          p_interest: string
          p_name: string
          p_owner: string
          p_phone: string
        }
        Returns: string
      }
      crm_follow_up_cancel: { Args: { p_id: string }; Returns: undefined }
      crm_follow_up_claim_send: {
        Args: { p_id: string }
        Returns: {
          attempt: number
          follow_up_type: string
          id: string
          image_path: string
          recipient: string
          template_name: string
        }[]
      }
      crm_follow_up_finish_send: {
        Args: {
          p_id: string
          p_provider_id: string
          p_reason: string
          p_status: string
        }
        Returns: undefined
      }
      crm_follow_up_pending_send: { Args: never; Returns: string[] }
      crm_follow_up_pick: {
        Args: {
          p_attempt: number
          p_template: boolean
          p_type: string
          r: Database["public"]["Tables"]["crm_follow_up_rules"]["Row"]
        }
        Returns: string
      }
      crm_follow_up_run_now: { Args: never; Returns: Json }
      crm_follow_up_second_allowed: {
        Args: {
          p_type: string
          r: Database["public"]["Tables"]["crm_follow_up_rules"]["Row"]
        }
        Returns: boolean
      }
      crm_follow_up_simulation_clock: {
        Args: { p_owner: string }
        Returns: Json
      }
      crm_follow_up_stop_reason: { Args: { p_queue: string }; Returns: string }
      crm_follow_up_tick: {
        Args: { p_now?: string; p_owner: string }
        Returns: Json
      }
      crm_follow_up_window: {
        Args: { p_at: string; p_end: number; p_start: number }
        Returns: string
      }
      crm_lead_classify: {
        Args: { p_conv: string }
        Returns: {
          label: string
          reason: string
        }[]
      }
      crm_phone_digits: { Args: { p: string }; Returns: string }
      crm_whatsapp_claim_reply: {
        Args: {
          p_approved_after: string
          p_id: string
          p_initial_review?: boolean
          p_owner: string
          p_policy: string
        }
        Returns: Json
      }
      crm_whatsapp_finish_reply: {
        Args: {
          p_id: string
          p_owner: string
          p_provider?: string
          p_status: string
        }
        Returns: undefined
      }
      crm_whatsapp_receive: {
        Args: {
          p_ad: string
          p_customer: string
          p_handoff: Json
          p_kind: string
          p_name: string
          p_occurred: string
          p_owner: string
          p_phone: string
          p_provider: string
          p_reply: string
          p_state: Json
          p_text: string
          p_version: number
        }
        Returns: Json
      }
      crm_whatsapp_review_reply: { Args: { p_id: string }; Returns: undefined }
      crm_whatsapp_takeover: {
        Args: { p_id: string; p_version: number }
        Returns: undefined
      }
      finish_notion_task_server: {
        Args: {
          p_hash: string
          p_lock: string
          p_note: string
          p_owner: string
          p_page: string
          p_pull?: Json
          p_remote_edited: string
          p_url: string
          p_version: string
        }
        Returns: boolean
      }
      is_commission_admin: { Args: never; Returns: boolean }
      manage_artwork: {
        Args: {
          p_buyer?: string
          p_date?: string
          p_expected?: string
          p_price?: number
          p_project: string
          p_state: string
        }
        Returns: undefined
      }
      meta_agent_reserve_budget: {
        Args: {
          p_amount_microusd: number
          p_limit_microusd: number
          p_owner: string
        }
        Returns: boolean
      }
      meta_agent_reserve_request: {
        Args: {
          p_amount_microusd: number
          p_limit_microusd: number
          p_owner: string
          p_request: string
        }
        Returns: boolean
      }
      meta_agent_settle_request: {
        Args: {
          p_consumed_bound_microusd: number
          p_owner: string
          p_request: string
        }
        Returns: boolean
      }
      meta_private_runtime_rpc: {
        Args: {
          p_key?: string
          p_operation: string
          p_owner?: string
          p_payload?: Json
        }
        Returns: Json
      }
      new_project_sketch: {
        Args: { p_photo: string; p_project: string }
        Returns: string
      }
      photo_parent_owned: {
        Args: { kind: string; parent: string }
        Returns: boolean
      }
      project_commission_generated: {
        Args: { p_project_id: string }
        Returns: number
      }
      project_quality_complete: {
        Args: { p_project: string }
        Returns: boolean
      }
      project_sketch_approved: { Args: { p_project: string }; Returns: boolean }
      record_supplier_payment: {
        Args: {
          p_amount: number
          p_date: string
          p_expected_paid: number
          p_note: string
          p_purchase_id: string
        }
        Returns: undefined
      }
      register_commission_payment: { Args: { p_payment: Json }; Returns: Json }
      register_confirmed_sale: {
        Args: { p_data: Json; p_request: string }
        Returns: string
      }
      register_historical_commission: { Args: { p_entry: Json }; Returns: Json }
      register_loan_payment: { Args: { entry: Json }; Returns: Json }
      save_crm_opportunity: {
        Args: {
          p_activity?: Json
          p_expected_version: number
          p_id: string
          p_request_id: string
          p_value: Json
        }
        Returns: Json
      }
      save_sale_schedule: {
        Args: {
          p_project: string
          p_promised_date?: string
          p_sale_date: string
        }
        Returns: undefined
      }
      set_primary_work_photo: { Args: { photo_id: string }; Returns: undefined }
      sync_cost_payable: {
        Args: { p_id: string; p_kind: string }
        Returns: string
      }
      voice_command_status: { Args: never; Returns: boolean }
      voice_normalize: { Args: { v: string }; Returns: string }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
