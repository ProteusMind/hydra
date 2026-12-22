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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      admin_audit: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          id?: never
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          id?: never
          user_id?: string
        }
        Relationships: []
      }
      admin_invites: {
        Row: {
          created_at: string
          email: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
        }
        Update: {
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      chats: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      config: {
        Row: {
          access_override: string | null
          auto_holders: boolean
          buy_url: string | null
          cooldown_seconds: number
          daily_usd: number
          expensive_limit: number
          global_concurrency: number
          guest_limit: number
          holder_limit: number
          hourly_usd: number
          image_limit: number
          ip_limit: number
          launch_at: string | null
          minimum_usd: number
          model_routes: NonNullable<Json>
          output_tokens: number
          paused: boolean
          rewards_wallet: string | null
          session_concurrency: number
          singleton: boolean
          token_ca: string | null
          turnstile: boolean
          wallet_limit: number
          x_url: string | null
        }
        ComputedFields: never
        Insert: {
          access_override?: string | null
          auto_holders?: boolean
          buy_url?: string | null
          cooldown_seconds?: number
          daily_usd?: number
          expensive_limit?: number
          global_concurrency?: number
          guest_limit?: number
          holder_limit?: number
          hourly_usd?: number
          image_limit?: number
          ip_limit?: number
          launch_at?: string | null
          minimum_usd?: number
          model_routes?: NonNullable<Json>
          output_tokens?: number
          paused?: boolean
          rewards_wallet?: string | null
          session_concurrency?: number
          singleton?: boolean
          token_ca?: string | null
          turnstile?: boolean
          wallet_limit?: number
          x_url?: string | null
        }
        Update: {
          access_override?: string | null
          auto_holders?: boolean
          buy_url?: string | null
          cooldown_seconds?: number
          daily_usd?: number
          expensive_limit?: number
          global_concurrency?: number
          guest_limit?: number
          holder_limit?: number
          hourly_usd?: number
          image_limit?: number
          ip_limit?: number
          launch_at?: string | null
          minimum_usd?: number
          model_routes?: NonNullable<Json>
          output_tokens?: number
          paused?: boolean
          rewards_wallet?: string | null
          session_concurrency?: number
          singleton?: boolean
          token_ca?: string | null
          turnstile?: boolean
          wallet_limit?: number
          x_url?: string | null
        }
        Relationships: []
      }
      deployments: {
        Row: {
          active: boolean
          compute_node: boolean
          evidence: string
          id: string
          milestone: number
          name: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          compute_node?: boolean
          evidence: string
          id?: string
          milestone: number
          name: string
          verified_at?: string
        }
        Update: {
          active?: boolean
          compute_node?: boolean
          evidence?: string
          id?: string
          milestone?: number
          name?: string
          verified_at?: string
        }
        Relationships: []
      }
      expenses: {
        Row: {
          amount_usd: number | null
          description: string
          id: string
          lamports: number | null
          paid_at: string
          reference: string
        }
        ComputedFields: never
        Insert: {
          amount_usd?: number | null
          description: string
          id?: string
          lamports?: number | null
          paid_at: string
          reference: string
        }
        Update: {
          amount_usd?: number | null
          description?: string
          id?: string
          lamports?: number | null
          paid_at?: string
          reference?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          chat_id: string
          citations: NonNullable<Json>
          content: string
          context_text: string | null
          created_at: string
          id: string
          image_path: string | null
          mode: string | null
          model: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          chat_id: string
          citations?: NonNullable<Json>
          content: string
          context_text?: string | null
          created_at?: string
          id?: string
          image_path?: string | null
          mode?: string | null
          model?: string | null
          role: string
        }
        Update: {
          chat_id?: string
          citations?: NonNullable<Json>
          content?: string
          context_text?: string | null
          created_at?: string
          id?: string
          image_path?: string | null
          mode?: string | null
          model?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
        ]
      }
      network_revision: {
        Row: {
          revision: string
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          revision?: string
          singleton?: boolean
        }
        Update: {
          revision?: string
          singleton?: boolean
        }
        Relationships: []
      }
      requests: {
        Row: {
          actual_usd: number | null
          cancel_requested: boolean
          category: string
          chat_id: string | null
          error_code: string | null
          id: string
          ip: string
          lease_until: string
          model: string
          replaces: string | null
          reserved_usd: number
          started_at: string
          state: string
          usage: Json | null
          user_id: string | null
          wallet: string | null
        }
        ComputedFields: never
        Insert: {
          actual_usd?: number | null
          cancel_requested?: boolean
          category: string
          chat_id?: string | null
          error_code?: string | null
          id: string
          ip: string
          lease_until: string
          model: string
          replaces?: string | null
          reserved_usd: number
          started_at?: string
          state?: string
          usage?: Json | null
          user_id?: string | null
          wallet?: string | null
        }
        Update: {
          actual_usd?: number | null
          cancel_requested?: boolean
          category?: string
          chat_id?: string | null
          error_code?: string | null
          id?: string
          ip?: string
          lease_until?: string
          model?: string
          replaces?: string | null
          reserved_usd?: number
          started_at?: string
          state?: string
          usage?: Json | null
          user_id?: string | null
          wallet?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requests_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "chats"
            referencedColumns: ["id"]
          },
        ]
      }
      rewards: {
        Row: {
          block_time: string
          lamports: number
          observed_at: string
          operating_lamports: number | null
          price_at: string | null
          program: string
          reserve_lamports: number | null
          signature: string
          sol_usd: number | null
          wallet: string
        }
        ComputedFields: never
        Insert: {
          block_time: string
          lamports: number
          observed_at?: string
          operating_lamports?: never
          price_at?: string | null
          program: string
          reserve_lamports?: never
          signature: string
          sol_usd?: number | null
          wallet: string
        }
        Update: {
          block_time?: string
          lamports?: number
          observed_at?: string
          operating_lamports?: never
          price_at?: string | null
          program?: string
          reserve_lamports?: never
          signature?: string
          sol_usd?: number | null
          wallet?: string
        }
        Relationships: []
      }
      status_revision: {
        Row: {
          revision: string
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          revision?: string
          singleton?: boolean
        }
        Update: {
          revision?: string
          singleton?: boolean
        }
        Relationships: []
      }
      treasury_sync: {
        Row: {
          before_signature: string | null
          high_watermark: string | null
          last_error: string | null
          last_success: string | null
          lease_id: string | null
          lease_until: string | null
          pending_head: string | null
          wallet: string
        }
        ComputedFields: never
        Insert: {
          before_signature?: string | null
          high_watermark?: string | null
          last_error?: string | null
          last_success?: string | null
          lease_id?: string | null
          lease_until?: string | null
          pending_head?: string | null
          wallet: string
        }
        Update: {
          before_signature?: string | null
          high_watermark?: string | null
          last_error?: string | null
          last_success?: string | null
          lease_id?: string | null
          lease_until?: string | null
          pending_head?: string | null
          wallet?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      wallet_challenges: {
        Row: {
          consumed_at: string | null
          expires_at: string
          id: string
          message: string
          user_id: string
          wallet: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          expires_at: string
          id?: string
          message: string
          user_id: string
          wallet: string
        }
        Update: {
          consumed_at?: string | null
          expires_at?: string
          id?: string
          message?: string
          user_id?: string
          wallet?: string
        }
        Relationships: []
      }
      wallet_sessions: {
        Row: {
          checked_at: string | null
          holder_mint: string | null
          holder_until: string | null
          user_id: string
          verified_usd: number | null
          wallet: string
          wallet_until: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          holder_mint?: string | null
          holder_until?: string | null
          user_id: string
          verified_usd?: number | null
          wallet: string
          wallet_until: string
        }
        Update: {
          checked_at?: string | null
          holder_mint?: string | null
          holder_until?: string | null
          user_id?: string
          verified_usd?: number | null
          wallet?: string
          wallet_until?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_settings: {
        Args: { p_admin: string; p_changes: Json; p_launch: boolean }
        Returns: undefined
      }
      claim_holder_check: {
        Args: { p_user: string; p_wallet: string }
        Returns: boolean
      }
      claim_treasury: {
        Args: { p_lease: string; p_wallet: string }
        Returns: {
          before_signature: string | null
          high_watermark: string | null
          last_error: string | null
          last_success: string | null
          lease_id: string | null
          lease_until: string | null
          pending_head: string | null
          wallet: string
        }[]
        SetofOptions: {
          from: "*"
          to: "treasury_sync"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      consume_challenge: {
        Args: { p_id: string; p_user: string; p_wallet: string }
        Returns: boolean
      }
      current_access: { Args: Record<PropertyKey, never>; Returns: string }
      effective_access: {
        Args: {
          at_time: string
          c: Omit<
            Database["public"]["Tables"]["config"]["Row"],
            Database["public"]["Tables"]["config"]["ComputedFields"]
          >
        }
        Returns: string
      }
      finish_request: {
        Args: {
          p_actual: number
          p_citations?: Json
          p_error: string
          p_id: string
          p_image?: string
          p_message?: string
          p_mode?: string
          p_state: string
          p_usage: Json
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
      metrics: { Args: Record<PropertyKey, never>; Returns: Json }
      reserve_request: {
        Args: {
          p_category: string
          p_chat?: string
          p_context?: string
          p_existing?: boolean
          p_id: string
          p_ip: string
          p_max: number
          p_mint: string
          p_model: string
          p_prompt?: string
          p_replace?: string
          p_revision: string
          p_turnstile: boolean
          p_user: string
        }
        Returns: string
      }
      treasury_totals: { Args: { p_wallet: string }; Returns: Json }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
    },
  },
} as const
