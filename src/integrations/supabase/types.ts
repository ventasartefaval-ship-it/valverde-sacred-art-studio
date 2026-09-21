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
      commission_payments: {
        Row: {
          amount: number
          created_at: string
          date: string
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
          id?: string
          method?: string
          note?: string
          owner_user_id?: string
          project_id?: string | null
          seller_id?: string
        }
        Relationships: [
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
          project_id: string | null
          quantity: number
          receipt: string | null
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
          project_id?: string | null
          quantity?: number
          receipt?: string | null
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
          project_id?: string | null
          quantity?: number
          receipt?: string | null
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
            foreignKeyName: "cost_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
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
          person: string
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
          person?: string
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
          person?: string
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
            foreignKeyName: "labor_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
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
      production_steps: {
        Row: {
          created_at: string
          done_date: string | null
          id: string
          name: string
          notes: string
          owner_user_id: string
          planned_date: string | null
          project_id: string
          responsible: string
          status: string
          step_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          done_date?: string | null
          id?: string
          name: string
          notes?: string
          owner_user_id?: string
          planned_date?: string | null
          project_id: string
          responsible?: string
          status?: string
          step_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          done_date?: string | null
          id?: string
          name?: string
          notes?: string
          owner_user_id?: string
          planned_date?: string | null
          project_id?: string
          responsible?: string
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
      projects: {
        Row: {
          advance: number
          client_id: string | null
          code: string | null
          commission_rate: number
          created_at: string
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
          promised_date: string | null
          quote_id: string | null
          seller_id: string | null
          start_date: string | null
          status: string
          updated_at: string
          work_type: string
        }
        Insert: {
          advance?: number
          client_id?: string | null
          code?: string | null
          commission_rate?: number
          created_at?: string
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
          promised_date?: string | null
          quote_id?: string | null
          seller_id?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string
          work_type?: string
        }
        Update: {
          advance?: number
          client_id?: string | null
          code?: string | null
          commission_rate?: number
          created_at?: string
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
          promised_date?: string | null
          quote_id?: string | null
          seller_id?: string | null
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
      supplier_purchases: {
        Row: {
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
          supplier_id: string | null
          total: number
          updated_at: string
        }
        Insert: {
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
          supplier_id?: string | null
          total?: number
          updated_at?: string
        }
        Update: {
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
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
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
