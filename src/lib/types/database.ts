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
      activity_log: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          id: number
          message: string
          module: string
          organization_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          id?: never
          message: string
          module: string
          organization_id: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          id?: never
          message?: string
          module?: string
          organization_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_audit_log: {
        Row: {
          action: string
          admin_id: string | null
          created_at: string
          details: NonNullable<Json>
          id: number
          organization_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: never
          organization_id?: string | null
        }
        Update: {
          action?: string
          admin_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          id?: never
          organization_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_supervision: {
        Row: {
          admin_id: string
          organization_id: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          organization_id: string
          started_at?: string
        }
        Update: {
          admin_id?: string
          organization_id?: string
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_supervision_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_channels: {
        Row: {
          asset_id: string
          channel_id: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          channel_id: string
          organization_id: string
        }
        Update: {
          asset_id?: string
          channel_id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_channels_asset_id_organization_id_fkey"
            columns: ["asset_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "asset_channels_channel_id_organization_id_fkey"
            columns: ["channel_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "asset_channels_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      assets: {
        Row: {
          alt_text: string | null
          created_at: string
          file_name: string
          file_path: string
          file_type: Database["public"]["Enums"]["asset_type"]
          height: number | null
          id: string
          metadata: NonNullable<Json>
          mime_type: string | null
          organization_id: string
          size_bytes: number | null
          updated_at: string
          uploaded_by: string | null
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          created_at?: string
          file_name: string
          file_path: string
          file_type: Database["public"]["Enums"]["asset_type"]
          height?: number | null
          id?: string
          metadata?: NonNullable<Json>
          mime_type?: string | null
          organization_id: string
          size_bytes?: number | null
          updated_at?: string
          uploaded_by?: string | null
          width?: number | null
        }
        Update: {
          alt_text?: string | null
          created_at?: string
          file_name?: string
          file_path?: string
          file_type?: Database["public"]["Enums"]["asset_type"]
          height?: number | null
          id?: string
          metadata?: NonNullable<Json>
          mime_type?: string | null
          organization_id?: string
          size_bytes?: number | null
          updated_at?: string
          uploaded_by?: string | null
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "assets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      attribute_channels: {
        Row: {
          attribute_id: string
          channel_id: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          attribute_id: string
          channel_id: string
          organization_id: string
        }
        Update: {
          attribute_id?: string
          channel_id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attribute_channels_attribute_id_organization_id_fkey"
            columns: ["attribute_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "attributes"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "attribute_channels_channel_id_organization_id_fkey"
            columns: ["channel_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "attribute_channels_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      attribute_groups: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string
          scope: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id: string
          scope?: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          scope?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "attribute_groups_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      attributes: {
        Row: {
          all_channels: boolean
          code: string
          created_at: string
          description: string | null
          group_id: string | null
          id: string
          is_exportable: boolean
          is_filterable: boolean
          is_localizable: boolean
          is_pdp_visible: boolean
          is_required: boolean
          labels: NonNullable<Json>
          level: Database["public"]["Enums"]["attribute_level"]
          name: string
          options: NonNullable<Json>
          organization_id: string
          regulation: string | null
          sort_order: number
          status: Database["public"]["Enums"]["lifecycle_status"]
          type: Database["public"]["Enums"]["attribute_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          all_channels?: boolean
          code: string
          created_at?: string
          description?: string | null
          group_id?: string | null
          id?: string
          is_exportable?: boolean
          is_filterable?: boolean
          is_localizable?: boolean
          is_pdp_visible?: boolean
          is_required?: boolean
          labels?: NonNullable<Json>
          level?: Database["public"]["Enums"]["attribute_level"]
          name: string
          options?: NonNullable<Json>
          organization_id: string
          regulation?: string | null
          sort_order?: number
          status?: Database["public"]["Enums"]["lifecycle_status"]
          type?: Database["public"]["Enums"]["attribute_type"]
          updated_at?: string
        }
        Update: {
          all_channels?: boolean
          code?: string
          created_at?: string
          description?: string | null
          group_id?: string | null
          id?: string
          is_exportable?: boolean
          is_filterable?: boolean
          is_localizable?: boolean
          is_pdp_visible?: boolean
          is_required?: boolean
          labels?: NonNullable<Json>
          level?: Database["public"]["Enums"]["attribute_level"]
          name?: string
          options?: NonNullable<Json>
          organization_id?: string
          regulation?: string | null
          sort_order?: number
          status?: Database["public"]["Enums"]["lifecycle_status"]
          type?: Database["public"]["Enums"]["attribute_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attributes_group_id_organization_id_fkey"
            columns: ["group_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "attribute_groups"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "attributes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          code: string
          created_at: string
          description: string | null
          family_id: string | null
          id: string
          level: number
          name: string
          organization_id: string
          parent_id: string | null
          sort_order: number
          status: Database["public"]["Enums"]["lifecycle_status"]
          tree_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          family_id?: string | null
          id?: string
          level?: number
          name: string
          organization_id: string
          parent_id?: string | null
          sort_order?: number
          status?: Database["public"]["Enums"]["lifecycle_status"]
          tree_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          family_id?: string | null
          id?: string
          level?: number
          name?: string
          organization_id?: string
          parent_id?: string | null
          sort_order?: number
          status?: Database["public"]["Enums"]["lifecycle_status"]
          tree_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_family_id_organization_id_fkey"
            columns: ["family_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "product_families"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "categories_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categories_parent_id_organization_id_fkey"
            columns: ["parent_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "categories_tree_id_organization_id_fkey"
            columns: ["tree_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "category_trees"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      category_trees: {
        Row: {
          created_at: string
          id: string
          name: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          organization_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "category_trees_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      channels: {
        Row: {
          api_key_hint: string | null
          connector: string | null
          connector_kind: string
          created_at: string
          description: string | null
          endpoint_url: string | null
          feed_enabled: boolean
          feed_format: string
          feed_token_hash: string | null
          feed_token_hint: string | null
          id: string
          last_sync_at: string | null
          locales: string[]
          name: string
          only_published: boolean
          organization_id: string
          secret_id: string | null
          settings: NonNullable<Json>
          status: Database["public"]["Enums"]["channel_status"]
          type: Database["public"]["Enums"]["channel_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_key_hint?: string | null
          connector?: string | null
          connector_kind?: string
          created_at?: string
          description?: string | null
          endpoint_url?: string | null
          feed_enabled?: boolean
          feed_format?: string
          feed_token_hash?: string | null
          feed_token_hint?: string | null
          id?: string
          last_sync_at?: string | null
          locales?: string[]
          name: string
          only_published?: boolean
          organization_id: string
          secret_id?: string | null
          settings?: NonNullable<Json>
          status?: Database["public"]["Enums"]["channel_status"]
          type?: Database["public"]["Enums"]["channel_type"]
          updated_at?: string
        }
        Update: {
          api_key_hint?: string | null
          connector?: string | null
          connector_kind?: string
          created_at?: string
          description?: string | null
          endpoint_url?: string | null
          feed_enabled?: boolean
          feed_format?: string
          feed_token_hash?: string | null
          feed_token_hint?: string | null
          id?: string
          last_sync_at?: string | null
          locales?: string[]
          name?: string
          only_published?: boolean
          organization_id?: string
          secret_id?: string | null
          settings?: NonNullable<Json>
          status?: Database["public"]["Enums"]["channel_status"]
          type?: Database["public"]["Enums"]["channel_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "channels_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      compliance_regulations: {
        Row: {
          applies_by_default: boolean
          banned_terms: string[]
          check_type: Database["public"]["Enums"]["compliance_check"]
          code: string
          color: string | null
          created_at: string
          deadline_label: string | null
          description: string | null
          icon: string | null
          id: string
          is_active: boolean
          name: string
          organization_id: string | null
          recommended_attributes: string[]
          required_attributes: string[]
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          applies_by_default?: boolean
          banned_terms?: string[]
          check_type?: Database["public"]["Enums"]["compliance_check"]
          code: string
          color?: string | null
          created_at?: string
          deadline_label?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          name: string
          organization_id?: string | null
          recommended_attributes?: string[]
          required_attributes?: string[]
          sort_order?: number
        }
        Update: {
          applies_by_default?: boolean
          banned_terms?: string[]
          check_type?: Database["public"]["Enums"]["compliance_check"]
          code?: string
          color?: string | null
          created_at?: string
          deadline_label?: string | null
          description?: string | null
          icon?: string | null
          id?: string
          is_active?: boolean
          name?: string
          organization_id?: string | null
          recommended_attributes?: string[]
          required_attributes?: string[]
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "compliance_regulations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      family_attributes: {
        Row: {
          attribute_id: string
          family_id: string
          organization_id: string
          required: boolean
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          attribute_id: string
          family_id: string
          organization_id: string
          required?: boolean
          sort_order?: number
        }
        Update: {
          attribute_id?: string
          family_id?: string
          organization_id?: string
          required?: boolean
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "family_attributes_attribute_id_organization_id_fkey"
            columns: ["attribute_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "attributes"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "family_attributes_family_id_organization_id_fkey"
            columns: ["family_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "product_families"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "family_attributes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      import_export_logs: {
        Row: {
          created_at: string
          created_by: string | null
          entity: string
          errors: NonNullable<Json>
          file_name: string | null
          id: string
          organization_id: string
          profile_id: string | null
          rows_error: number
          rows_ok: number
          rows_processed: number
          status: Database["public"]["Enums"]["io_status"]
          type: Database["public"]["Enums"]["io_type"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          entity?: string
          errors?: NonNullable<Json>
          file_name?: string | null
          id?: string
          organization_id: string
          profile_id?: string | null
          rows_error?: number
          rows_ok?: number
          rows_processed?: number
          status?: Database["public"]["Enums"]["io_status"]
          type: Database["public"]["Enums"]["io_type"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entity?: string
          errors?: NonNullable<Json>
          file_name?: string | null
          id?: string
          organization_id?: string
          profile_id?: string | null
          rows_error?: number
          rows_ok?: number
          rows_processed?: number
          status?: Database["public"]["Enums"]["io_status"]
          type?: Database["public"]["Enums"]["io_type"]
        }
        Relationships: [
          {
            foreignKeyName: "import_export_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_export_logs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "io_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          full_name: string | null
          id: string
          invited_by: string | null
          organization_id: string
          role_id: string
          status: Database["public"]["Enums"]["invitation_status"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          expires_at?: string
          full_name?: string | null
          id?: string
          invited_by?: string | null
          organization_id: string
          role_id: string
          status?: Database["public"]["Enums"]["invitation_status"]
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          full_name?: string | null
          id?: string
          invited_by?: string | null
          organization_id?: string
          role_id?: string
          status?: Database["public"]["Enums"]["invitation_status"]
        }
        Relationships: [
          {
            foreignKeyName: "invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          amount_cents: number
          created_at: string
          currency: string
          due_at: string | null
          hosted_invoice_url: string | null
          id: string
          issued_at: string | null
          number: string | null
          organization_id: string
          paid_at: string | null
          pdf_url: string | null
          status: Database["public"]["Enums"]["invoice_status"]
          stripe_invoice_id: string | null
          subscription_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number
          created_at?: string
          currency?: string
          due_at?: string | null
          hosted_invoice_url?: string | null
          id?: string
          issued_at?: string | null
          number?: string | null
          organization_id: string
          paid_at?: string | null
          pdf_url?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          stripe_invoice_id?: string | null
          subscription_id?: string | null
        }
        Update: {
          amount_cents?: number
          created_at?: string
          currency?: string
          due_at?: string | null
          hosted_invoice_url?: string | null
          id?: string
          issued_at?: string | null
          number?: string | null
          organization_id?: string
          paid_at?: string | null
          pdf_url?: string | null
          status?: Database["public"]["Enums"]["invoice_status"]
          stripe_invoice_id?: string | null
          subscription_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      io_profiles: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          created_by: string | null
          description: string | null
          entity: Database["public"]["Enums"]["io_entity"]
          id: string
          mode: string
          name: string
          organization_id: string
          updated_at: string
          usage: Database["public"]["Enums"]["io_usage"]
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          entity: Database["public"]["Enums"]["io_entity"]
          id?: string
          mode?: string
          name: string
          organization_id: string
          updated_at?: string
          usage?: Database["public"]["Enums"]["io_usage"]
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          entity?: Database["public"]["Enums"]["io_entity"]
          id?: string
          mode?: string
          name?: string
          organization_id?: string
          updated_at?: string
          usage?: Database["public"]["Enums"]["io_usage"]
        }
        Relationships: [
          {
            foreignKeyName: "io_profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      mapping_profiles: {
        Row: {
          block_publish: boolean
          category_id: string | null
          channel_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean
          last_ready: number | null
          last_run_at: string | null
          last_total: number | null
          locale: string | null
          name: string
          only_published: boolean
          organization_id: string
          rules: NonNullable<Json>
          target_fields: NonNullable<Json>
          template: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          block_publish?: boolean
          category_id?: string | null
          channel_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          last_ready?: number | null
          last_run_at?: string | null
          last_total?: number | null
          locale?: string | null
          name: string
          only_published?: boolean
          organization_id: string
          rules?: NonNullable<Json>
          target_fields?: NonNullable<Json>
          template?: string
          updated_at?: string
        }
        Update: {
          block_publish?: boolean
          category_id?: string | null
          channel_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean
          last_ready?: number | null
          last_run_at?: string | null
          last_total?: number | null
          locale?: string | null
          name?: string
          only_published?: boolean
          organization_id?: string
          rules?: NonNullable<Json>
          target_fields?: NonNullable<Json>
          template?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mapping_profiles_category_id_organization_id_fkey"
            columns: ["category_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "mapping_profiles_channel_id_organization_id_fkey"
            columns: ["channel_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "mapping_profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      mapping_readiness: {
        Row: {
          computed_at: string
          issues: NonNullable<Json>
          organization_id: string
          product_id: string
          profile_id: string
          ready: boolean
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          issues?: NonNullable<Json>
          organization_id: string
          product_id: string
          profile_id: string
          ready: boolean
        }
        Update: {
          computed_at?: string
          issues?: NonNullable<Json>
          organization_id?: string
          product_id?: string
          profile_id?: string
          ready?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "mapping_readiness_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mapping_readiness_product_id_organization_id_fkey"
            columns: ["product_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "mapping_readiness_profile_id_organization_id_fkey"
            columns: ["profile_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "mapping_profiles"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      organizations: {
        Row: {
          billing_required: boolean
          created_at: string
          id: string
          locales: string[]
          name: string
          settings: NonNullable<Json>
          slug: string
          status: Database["public"]["Enums"]["org_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_required?: boolean
          created_at?: string
          id?: string
          locales?: string[]
          name: string
          settings?: NonNullable<Json>
          slug: string
          status?: Database["public"]["Enums"]["org_status"]
          updated_at?: string
        }
        Update: {
          billing_required?: boolean
          created_at?: string
          id?: string
          locales?: string[]
          name?: string
          settings?: NonNullable<Json>
          slug?: string
          status?: Database["public"]["Enums"]["org_status"]
          updated_at?: string
        }
        Relationships: []
      }
      plans: {
        Row: {
          code: string
          contact_sales: boolean
          created_at: string
          currency: string
          description: string | null
          features: NonNullable<Json>
          id: string
          interval: Database["public"]["Enums"]["billing_interval"]
          is_active: boolean
          is_default: boolean
          max_assets: number | null
          max_products: number | null
          max_storage_mb: number | null
          max_users: number | null
          name: string
          price_cents: number
          sort_order: number
          stripe_price_id: string | null
          trial_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          contact_sales?: boolean
          created_at?: string
          currency?: string
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          interval?: Database["public"]["Enums"]["billing_interval"]
          is_active?: boolean
          is_default?: boolean
          max_assets?: number | null
          max_products?: number | null
          max_storage_mb?: number | null
          max_users?: number | null
          name: string
          price_cents?: number
          sort_order?: number
          stripe_price_id?: string | null
          trial_days?: number
          updated_at?: string
        }
        Update: {
          code?: string
          contact_sales?: boolean
          created_at?: string
          currency?: string
          description?: string | null
          features?: NonNullable<Json>
          id?: string
          interval?: Database["public"]["Enums"]["billing_interval"]
          is_active?: boolean
          is_default?: boolean
          max_assets?: number | null
          max_products?: number | null
          max_storage_mb?: number | null
          max_users?: number | null
          name?: string
          price_cents?: number
          sort_order?: number
          stripe_price_id?: string | null
          trial_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      platform_admins: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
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
      product_assets: {
        Row: {
          asset_id: string
          created_at: string
          is_main: boolean
          organization_id: string
          product_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          created_at?: string
          is_main?: boolean
          organization_id: string
          product_id: string
          sort_order?: number
        }
        Update: {
          asset_id?: string
          created_at?: string
          is_main?: boolean
          organization_id?: string
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_assets_asset_id_organization_id_fkey"
            columns: ["asset_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "product_assets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_assets_product_id_organization_id_fkey"
            columns: ["product_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      product_attributes: {
        Row: {
          attribute_id: string
          locale: string
          organization_id: string
          product_id: string
          updated_at: string
          updated_by: string | null
          value: Json | null
        }
        ComputedFields: never
        Insert: {
          attribute_id: string
          locale?: string
          organization_id: string
          product_id: string
          updated_at?: string
          updated_by?: string | null
          value?: Json | null
        }
        Update: {
          attribute_id?: string
          locale?: string
          organization_id?: string
          product_id?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "product_attributes_attribute_id_organization_id_fkey"
            columns: ["attribute_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "attributes"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "product_attributes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_attributes_product_id_organization_id_fkey"
            columns: ["product_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      product_channel_publish: {
        Row: {
          channel_id: string
          error_message: string | null
          external_id: string | null
          external_url: string | null
          needs_sync: boolean
          organization_id: string
          product_id: string
          published_at: string | null
          status: Database["public"]["Enums"]["publish_status"]
          synced_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          error_message?: string | null
          external_id?: string | null
          external_url?: string | null
          needs_sync?: boolean
          organization_id: string
          product_id: string
          published_at?: string | null
          status?: Database["public"]["Enums"]["publish_status"]
          synced_at?: string | null
          updated_at?: string
        }
        Update: {
          channel_id?: string
          error_message?: string | null
          external_id?: string | null
          external_url?: string | null
          needs_sync?: boolean
          organization_id?: string
          product_id?: string
          published_at?: string | null
          status?: Database["public"]["Enums"]["publish_status"]
          synced_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_channel_publish_channel_id_organization_id_fkey"
            columns: ["channel_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "channels"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "product_channel_publish_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_channel_publish_product_id_organization_id_fkey"
            columns: ["product_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      product_compliance: {
        Row: {
          evaluated_at: string
          is_publishable: boolean
          issues: NonNullable<Json>
          organization_id: string
          product_id: string
          score: number
        }
        ComputedFields: never
        Insert: {
          evaluated_at?: string
          is_publishable?: boolean
          issues?: NonNullable<Json>
          organization_id: string
          product_id: string
          score?: number
        }
        Update: {
          evaluated_at?: string
          is_publishable?: boolean
          issues?: NonNullable<Json>
          organization_id?: string
          product_id?: string
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_compliance_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_compliance_product_id_organization_id_fkey"
            columns: ["product_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      product_families: {
        Row: {
          code: string
          created_at: string
          description: string | null
          id: string
          name: string
          organization_id: string
          regulation_codes: string[]
          updated_at: string
          variant_axes: string[]
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          id?: string
          name: string
          organization_id: string
          regulation_codes?: string[]
          updated_at?: string
          variant_axes?: string[]
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          regulation_codes?: string[]
          updated_at?: string
          variant_axes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "product_families_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      product_history: {
        Row: {
          created_at: string
          field: string
          id: number
          locale: string
          new_value: string | null
          old_value: string | null
          organization_id: string
          product_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          field: string
          id?: never
          locale?: string
          new_value?: string | null
          old_value?: string | null
          organization_id: string
          product_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          field?: string
          id?: never
          locale?: string
          new_value?: string | null
          old_value?: string | null
          organization_id?: string
          product_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_history_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_history_product_id_organization_id_fkey"
            columns: ["product_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string | null
          completeness_score: number
          compliance_override: boolean
          created_at: string
          created_by: string | null
          family_id: string | null
          id: string
          kind: string
          name: string
          organization_id: string
          override_at: string | null
          override_by: string | null
          override_reason: string | null
          parent_id: string | null
          quality_score: number
          sku: string
          status: Database["public"]["Enums"]["product_status"]
          updated_at: string
          variant_axes: string[]
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          completeness_score?: number
          compliance_override?: boolean
          created_at?: string
          created_by?: string | null
          family_id?: string | null
          id?: string
          kind?: string
          name: string
          organization_id: string
          override_at?: string | null
          override_by?: string | null
          override_reason?: string | null
          parent_id?: string | null
          quality_score?: number
          sku: string
          status?: Database["public"]["Enums"]["product_status"]
          updated_at?: string
          variant_axes?: string[]
        }
        Update: {
          category_id?: string | null
          completeness_score?: number
          compliance_override?: boolean
          created_at?: string
          created_by?: string | null
          family_id?: string | null
          id?: string
          kind?: string
          name?: string
          organization_id?: string
          override_at?: string | null
          override_by?: string | null
          override_reason?: string | null
          parent_id?: string | null
          quality_score?: number
          sku?: string
          status?: Database["public"]["Enums"]["product_status"]
          updated_at?: string
          variant_axes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_organization_id_fkey"
            columns: ["category_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "products_family_id_organization_id_fkey"
            columns: ["family_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "product_families"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "products_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_parent_id_organization_id_fkey"
            columns: ["parent_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
          organization_id: string | null
          permissions: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
          organization_id?: string | null
          permissions?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          organization_id?: string | null
          permissions?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          notes: string | null
          organization_id: string
          plan_id: string
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          notes?: string | null
          organization_id: string
          plan_id: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          notes?: string | null
          organization_id?: string
          plan_id?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      support_messages: {
        Row: {
          author_id: string | null
          author_name: string | null
          body: string
          created_at: string
          id: number
          is_staff: boolean
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_name?: string | null
          body: string
          created_at?: string
          id?: never
          is_staff?: boolean
          ticket_id: string
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          body?: string
          created_at?: string
          id?: never
          is_staff?: boolean
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          category: string
          created_at: string
          created_by: string | null
          first_response_at: string | null
          id: string
          last_message_at: string
          last_message_by_staff: boolean
          module: string | null
          number: number
          organization_id: string
          priority: string
          resolved_at: string | null
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          first_response_at?: string | null
          id?: string
          last_message_at?: string
          last_message_by_staff?: boolean
          module?: string | null
          number?: never
          organization_id: string
          priority?: string
          resolved_at?: string | null
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          first_response_at?: string | null
          id?: string
          last_message_at?: string
          last_message_by_staff?: boolean
          module?: string | null
          number?: never
          organization_id?: string
          priority?: string
          resolved_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          created_at: string
          email: string
          full_name: string | null
          id: string
          last_access_at: string | null
          locales: string[]
          organization_id: string
          role_id: string
          status: Database["public"]["Enums"]["user_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          last_access_at?: string | null
          locales?: string[]
          organization_id: string
          role_id: string
          status?: Database["public"]["Enums"]["user_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          last_access_at?: string | null
          locales?: string[]
          organization_id?: string
          role_id?: string
          status?: Database["public"]["Enums"]["user_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "users_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "users_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      workflow_events: {
        Row: {
          action: Database["public"]["Enums"]["workflow_action"]
          comment: string | null
          created_at: string
          from_stage: string | null
          id: string
          organization_id: string
          to_stage: string | null
          user_id: string | null
          workflow_id: string
        }
        ComputedFields: never
        Insert: {
          action: Database["public"]["Enums"]["workflow_action"]
          comment?: string | null
          created_at?: string
          from_stage?: string | null
          id?: string
          organization_id: string
          to_stage?: string | null
          user_id?: string | null
          workflow_id: string
        }
        Update: {
          action?: Database["public"]["Enums"]["workflow_action"]
          comment?: string | null
          created_at?: string
          from_stage?: string | null
          id?: string
          organization_id?: string
          to_stage?: string | null
          user_id?: string | null
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflow_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflow_events_workflow_id_organization_id_fkey"
            columns: ["workflow_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workflows"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      workflow_templates: {
        Row: {
          created_at: string
          created_by: string | null
          default_priority: Database["public"]["Enums"]["workflow_priority"]
          description: string | null
          id: string
          is_active: boolean
          name: string
          on_complete: string
          organization_id: string
          stages: NonNullable<Json>
          trigger: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          default_priority?: Database["public"]["Enums"]["workflow_priority"]
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          on_complete?: string
          organization_id: string
          stages: NonNullable<Json>
          trigger?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          default_priority?: Database["public"]["Enums"]["workflow_priority"]
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          on_complete?: string
          organization_id?: string
          stages?: NonNullable<Json>
          trigger?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflow_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      workflows: {
        Row: {
          assigned_role: string | null
          assigned_to: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          current_stage: string | null
          description: string | null
          due_date: string | null
          id: string
          name: string
          on_complete: string
          organization_id: string
          priority: Database["public"]["Enums"]["workflow_priority"]
          product_id: string | null
          stage_due_at: string | null
          stage_index: number
          stages: NonNullable<Json>
          status: Database["public"]["Enums"]["workflow_status"]
          template_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_role?: string | null
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          current_stage?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          name: string
          on_complete?: string
          organization_id: string
          priority?: Database["public"]["Enums"]["workflow_priority"]
          product_id?: string | null
          stage_due_at?: string | null
          stage_index?: number
          stages?: NonNullable<Json>
          status?: Database["public"]["Enums"]["workflow_status"]
          template_id?: string | null
          updated_at?: string
        }
        Update: {
          assigned_role?: string | null
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          current_stage?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          name?: string
          on_complete?: string
          organization_id?: string
          priority?: Database["public"]["Enums"]["workflow_priority"]
          product_id?: string | null
          stage_due_at?: string | null
          stage_index?: number
          stages?: NonNullable<Json>
          status?: Database["public"]["Enums"]["workflow_status"]
          template_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "workflows_assigned_role_fkey"
            columns: ["assigned_role"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflows_assigned_to_organization_id_fkey"
            columns: ["assigned_to", "organization_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "workflows_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workflows_product_id_organization_id_fkey"
            columns: ["product_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "workflows_template_id_organization_id_fkey"
            columns: ["template_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "workflow_templates"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_ticket_message: {
        Args: { p_body: string; p_ticket: string }
        Returns: undefined
      }
      admin_delete_organization: {
        Args: { p_confirm: string; p_org: string }
        Returns: undefined
      }
      admin_prepare_org_deletion: {
        Args: { p_confirm: string; p_org: string }
        Returns: Json
      }
      admin_set_org_status: {
        Args: {
          p_org: string
          p_reason?: string
          p_status: Database["public"]["Enums"]["org_status"]
        }
        Returns: undefined
      }
      admin_update_subscription: {
        Args: {
          p_notes?: string
          p_org: string
          p_period_end?: string
          p_plan: string
          p_status: Database["public"]["Enums"]["subscription_status"]
          p_trial_ends_at?: string
        }
        Returns: undefined
      }
      admin_update_ticket: {
        Args: {
          p_assign_to_me?: boolean
          p_priority?: string
          p_ticket: string
        }
        Returns: undefined
      }
      attribute_usage: {
        Args: Record<PropertyKey, never>
        Returns: {
          attribute_id: string
          products: number
        }[]
      }
      billing_context: { Args: Record<PropertyKey, never>; Returns: Json }
      billing_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      billing_setup_required: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_manage_user: { Args: { p_user: string }; Returns: Json }
      can_sync_channel: { Args: { p_channel: string }; Returns: boolean }
      category_product_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          category_id: string
          products: number
        }[]
      }
      channel_connection_result: {
        Args: { p_channel: string; p_ok: boolean; p_synced?: boolean }
        Returns: undefined
      }
      channel_feed: {
        Args: { p_channel: string; p_token: string }
        Returns: Json
      }
      channel_secret_for_sync: { Args: { p_channel: string }; Returns: Json }
      channel_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          attributes: number
          channel_id: string
          errors: number
          published: number
          unpublished: number
        }[]
      }
      channel_sync_payload: {
        Args: { p_channel: string; p_limit?: number }
        Returns: Json
      }
      channel_sync_pending: {
        Args: Record<PropertyKey, never>
        Returns: {
          channel_id: string
          errors: number
          pending: number
        }[]
      }
      channel_sync_result: {
        Args: {
          p_channel: string
          p_external_id?: string
          p_external_url?: string
          p_message?: string
          p_ok: boolean
          p_product: string
        }
        Returns: undefined
      }
      clear_channel_credentials: {
        Args: { p_channel: string }
        Returns: undefined
      }
      compliance_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      create_family_from_template: {
        Args: { p_code: string; p_name: string; p_template: string }
        Returns: string
      }
      create_invitation: {
        Args: { p_email: string; p_full_name: string; p_role: string }
        Returns: string
      }
      create_ticket: {
        Args: {
          p_body: string
          p_category?: string
          p_module?: string
          p_priority?: string
          p_subject: string
        }
        Returns: string
      }
      create_variants: {
        Args: { p_axes?: string[]; p_parent: string; p_rows: Json }
        Returns: number
      }
      dam_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      dashboard_metrics: { Args: Record<PropertyKey, never>; Returns: Json }
      delete_workflow: { Args: { p_workflow: string }; Returns: undefined }
      family_usage: {
        Args: Record<PropertyKey, never>
        Returns: {
          family_id: string
          products: number
        }[]
      }
      force_publish: {
        Args: { p_product: string; p_publish?: boolean; p_reason: string }
        Returns: undefined
      }
      import_assets: { Args: { p_mode?: string; p_rows: Json }; Returns: Json }
      import_attribute_options: {
        Args: { p_mode?: string; p_rows: Json }
        Returns: Json
      }
      import_attributes: {
        Args: { p_mode?: string; p_rows: Json }
        Returns: Json
      }
      import_categories: {
        Args: { p_mode?: string; p_rows: Json }
        Returns: Json
      }
      import_products: {
        Args: { p_mode?: string; p_rows: Json }
        Returns: Json
      }
      is_platform_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      org_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      platform_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      product_family: { Args: { p_product: string }; Returns: string }
      product_list: {
        Args: { p_locale?: string }
        Returns: {
          category_id: string
          category_name: string
          channel_ids: string[]
          completeness: number
          compliance: number
          filter_values: Json
          id: string
          kind: string
          locales: string[]
          name: string
          parent_id: string
          publishable: boolean
          quality: number
          short_description: string
          sku: string
          status: Database["public"]["Enums"]["product_status"]
          updated_at: string
          variant_count: number
        }[]
      }
      public_plans: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string
          contact_sales: boolean
          currency: string
          description: string
          features: Json
          interval: string
          is_default: boolean
          max_assets: number
          max_products: number
          max_storage_mb: number
          max_users: number
          name: string
          price_cents: number
          trial_days: number
        }[]
      }
      publish_products: {
        Args: { p_channel: string; p_products: string[]; p_publish?: boolean }
        Returns: Json
      }
      remove_compliance_override: {
        Args: { p_product: string }
        Returns: undefined
      }
      rotate_feed_token: { Args: { p_channel: string }; Returns: string }
      set_channel_credentials: {
        Args: { p_api_key: string; p_api_secret?: string; p_channel: string }
        Returns: string
      }
      set_main_asset: {
        Args: { p_asset: string; p_product: string }
        Returns: undefined
      }
      set_ticket_status: {
        Args: { p_status: string; p_ticket: string }
        Returns: undefined
      }
      start_supervision: { Args: { p_org: string }; Returns: undefined }
      start_workflow: {
        Args: {
          p_comment?: string
          p_due?: string
          p_priority?: Database["public"]["Enums"]["workflow_priority"]
          p_product: string
          p_template: string
        }
        Returns: string
      }
      stop_supervision: { Args: Record<PropertyKey, never>; Returns: undefined }
      stripe_apply_subscription: {
        Args: {
          p_cancel_at_period_end: boolean
          p_customer: string
          p_org: string
          p_period_end: string
          p_period_start: string
          p_price: string
          p_status: string
          p_subscription: string
          p_trial_end?: string
        }
        Returns: string
      }
      stripe_set_customer: {
        Args: { p_customer: string; p_org: string }
        Returns: undefined
      }
      stripe_upsert_invoice: {
        Args: {
          p_amount: number
          p_currency: string
          p_customer: string
          p_due: string
          p_hosted: string
          p_invoice: string
          p_issued: string
          p_number: string
          p_paid: string
          p_pdf: string
          p_status: string
          p_subscription: string
        }
        Returns: undefined
      }
      support_stats: { Args: Record<PropertyKey, never>; Returns: Json }
      touch_last_access: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      update_my_profile: { Args: { p_full_name: string }; Returns: undefined }
      workflow_action: {
        Args: {
          p_action: string
          p_comment?: string
          p_user?: string
          p_workflow: string
        }
        Returns: Json
      }
      workflow_stats: { Args: Record<PropertyKey, never>; Returns: Json }
    }
    Enums: {
      asset_type: "image" | "video" | "pdf" | "doc"
      attribute_level: "product" | "sku" | "inheritable"
      attribute_type:
        | "text"
        | "text_multiline"
        | "integer"
        | "decimal"
        | "boolean"
        | "date"
        | "select"
        | "multiselect"
        | "url"
        | "image"
      billing_interval: "month" | "year"
      channel_status: "connected" | "pending" | "error" | "disabled"
      channel_type:
        | "ecommerce"
        | "marketplace"
        | "erp"
        | "print"
        | "gdsn"
        | "b2b"
        | "app"
        | "social"
        | "other"
      compliance_check: "fields" | "banned_terms" | "manual"
      invitation_status: "pending" | "accepted" | "revoked" | "expired"
      invoice_status: "draft" | "open" | "paid" | "void" | "uncollectible"
      io_entity:
        | "products"
        | "categories"
        | "attributes"
        | "attribute_options"
        | "assets"
      io_status: "processing" | "completed" | "completed_with_errors" | "failed"
      io_type: "import" | "export" | "template"
      io_usage: "both" | "export" | "import"
      lifecycle_status: "draft" | "active" | "archived"
      org_status: "active" | "suspended"
      product_status: "draft" | "published" | "incomplete"
      publish_status: "pending" | "published" | "error" | "unpublished"
      subscription_status:
        | "trialing"
        | "active"
        | "past_due"
        | "canceled"
        | "unpaid"
      user_status: "active" | "inactive" | "invited"
      workflow_action:
        | "create"
        | "approve"
        | "reject"
        | "comment"
        | "reassign"
        | "block"
        | "unblock"
      workflow_priority: "low" | "normal" | "high"
      workflow_status:
        | "pending"
        | "in_progress"
        | "approved"
        | "rejected"
        | "blocked"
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
      asset_type: ["image", "video", "pdf", "doc"],
      attribute_level: ["product", "sku", "inheritable"],
      attribute_type: [
        "text",
        "text_multiline",
        "integer",
        "decimal",
        "boolean",
        "date",
        "select",
        "multiselect",
        "url",
        "image",
      ],
      billing_interval: ["month", "year"],
      channel_status: ["connected", "pending", "error", "disabled"],
      channel_type: [
        "ecommerce",
        "marketplace",
        "erp",
        "print",
        "gdsn",
        "b2b",
        "app",
        "social",
        "other",
      ],
      compliance_check: ["fields", "banned_terms", "manual"],
      invitation_status: ["pending", "accepted", "revoked", "expired"],
      invoice_status: ["draft", "open", "paid", "void", "uncollectible"],
      io_entity: [
        "products",
        "categories",
        "attributes",
        "attribute_options",
        "assets",
      ],
      io_status: ["processing", "completed", "completed_with_errors", "failed"],
      io_type: ["import", "export", "template"],
      io_usage: ["both", "export", "import"],
      lifecycle_status: ["draft", "active", "archived"],
      org_status: ["active", "suspended"],
      product_status: ["draft", "published", "incomplete"],
      publish_status: ["pending", "published", "error", "unpublished"],
      subscription_status: [
        "trialing",
        "active",
        "past_due",
        "canceled",
        "unpaid",
      ],
      user_status: ["active", "inactive", "invited"],
      workflow_action: [
        "create",
        "approve",
        "reject",
        "comment",
        "reassign",
        "block",
        "unblock",
      ],
      workflow_priority: ["low", "normal", "high"],
      workflow_status: [
        "pending",
        "in_progress",
        "approved",
        "rejected",
        "blocked",
      ],
    },
  },
} as const
