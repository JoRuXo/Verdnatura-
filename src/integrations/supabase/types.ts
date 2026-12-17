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
      elementos_mapa: {
        Row: {
          almacen: boolean
          baldas: number | null
          categoria: string
          clave: string
          mostrar_nombre: boolean
          color: string
          created_at: string
          descripcion: string
          id: string
          modelo: string | null
          muelle: string | null
          nombre: string
          orden: number
          sentido: number | null
          tipo: string
          updated_at: string
          x0: number
          x1: number
          y0: number
          y1: number
        }
        Insert: {
          almacen?: boolean
          baldas?: number | null
          categoria?: string
          clave: string
          mostrar_nombre?: boolean
          color?: string
          created_at?: string
          descripcion?: string
          id?: string
          modelo?: string | null
          muelle?: string | null
          nombre: string
          orden?: number
          sentido?: number | null
          tipo: string
          updated_at?: string
          x0: number
          x1: number
          y0: number
          y1: number
        }
        Update: {
          almacen?: boolean
          baldas?: number | null
          categoria?: string
          clave?: string
          mostrar_nombre?: boolean
          color?: string
          created_at?: string
          descripcion?: string
          id?: string
          modelo?: string | null
          muelle?: string | null
          nombre?: string
          orden?: number
          sentido?: number | null
          tipo?: string
          updated_at?: string
          x0?: number
          x1?: number
          y0?: number
          y1?: number
        }
        Relationships: []
      }
      articulos: {
        Row: {
          aspecto: string | null
          caracteristicas: Json
          categoria: string
          created_at: string
          descripcion: string
          fotos: string[]
          id: string
          nombre: string
          stock_minimo: number | null
          unidad: string
          updated_at: string
        }
        Insert: {
          aspecto?: string | null
          caracteristicas?: Json
          categoria?: string
          created_at?: string
          descripcion?: string
          fotos?: string[]
          id?: string
          nombre: string
          stock_minimo?: number | null
          unidad?: string
          updated_at?: string
        }
        Update: {
          aspecto?: string | null
          caracteristicas?: Json
          categoria?: string
          created_at?: string
          descripcion?: string
          fotos?: string[]
          id?: string
          nombre?: string
          stock_minimo?: number | null
          unidad?: string
          updated_at?: string
        }
        Relationships: []
      }
      existencias: {
        Row: {
          articulo_id: string
          balda: number
          cantidad: number
          created_at: string
          elemento_id: string | null
          id: string
          nota: string
          posicion: number | null
          updated_at: string
        }
        Insert: {
          articulo_id: string
          balda?: number
          cantidad?: number
          created_at?: string
          elemento_id?: string | null
          id?: string
          nota?: string
          posicion?: number | null
          updated_at?: string
        }
        Update: {
          articulo_id?: string
          balda?: number
          cantidad?: number
          created_at?: string
          elemento_id?: string | null
          id?: string
          nota?: string
          posicion?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "existencias_articulo_id_fkey"
            columns: ["articulo_id"]
            isOneToOne: false
            referencedRelation: "articulos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "existencias_elemento_id_fkey"
            columns: ["elemento_id"]
            isOneToOne: false
            referencedRelation: "elementos_mapa"
            referencedColumns: ["id"]
          },
        ]
      }
      historial: {
        Row: {
          accion: string
          articulo_id: string | null
          articulo_nombre: string
          autor: string
          cantidad_antes: number | null
          cantidad_despues: number | null
          detalle: string
          elemento_id: string | null
          elemento_nombre: string
          fecha: string
          id: number
          tipo: string
          unidad: string
        }
        Insert: {
          accion: string
          articulo_id?: string | null
          articulo_nombre?: string
          autor?: string
          cantidad_antes?: number | null
          cantidad_despues?: number | null
          detalle?: string
          elemento_id?: string | null
          elemento_nombre?: string
          fecha?: string
          id?: never
          tipo: string
          unidad?: string
        }
        Update: {
          accion?: string
          articulo_id?: string | null
          articulo_nombre?: string
          autor?: string
          cantidad_antes?: number | null
          cantidad_despues?: number | null
          detalle?: string
          elemento_id?: string | null
          elemento_nombre?: string
          fecha?: string
          id?: never
          tipo?: string
          unidad?: string
        }
        Relationships: []
      }
      perfiles: {
        Row: {
          activo: boolean
          creado: string
          email: string
          id: string
          nombre: string
          propietario: boolean
          rol: string
        }
        Insert: {
          activo?: boolean
          creado?: string
          email?: string
          id: string
          nombre: string
          propietario?: boolean
          rol?: string
        }
        Update: {
          activo?: boolean
          creado?: string
          email?: string
          id?: string
          nombre?: string
          propietario?: boolean
          rol?: string
        }
        Relationships: []
      }
      copias_seguridad: {
        Row: {
          creada: string
          datos: Json
          fecha: string
        }
        Insert: {
          creada?: string
          datos: Json
          fecha?: string
        }
        Update: {
          creada?: string
          datos?: Json
          fecha?: string
        }
        Relationships: []
      }
      coches: {
        Row: {
          activo: boolean
          alias: string
          created_at: string
          id: string
          ilustracion: string | null
          nombre: string
          nombre_en: string
          orden: number
          updated_at: string
        }
        Insert: {
          activo?: boolean
          alias?: string
          created_at?: string
          id?: string
          ilustracion?: string | null
          nombre: string
          nombre_en?: string
          orden?: number
          updated_at?: string
        }
        Update: {
          activo?: boolean
          alias?: string
          created_at?: string
          id?: string
          ilustracion?: string | null
          nombre?: string
          nombre_en?: string
          orden?: number
          updated_at?: string
        }
        Relationships: []
      }
      coches_notas: {
        Row: {
          coche_id: string
          created_at: string
          notas: string
          updated_at: string
        }
        Insert: {
          coche_id: string
          created_at?: string
          notas?: string
          updated_at?: string
        }
        Update: {
          coche_id?: string
          created_at?: string
          notas?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coches_notas_coche_id_fkey"
            columns: ["coche_id"]
            isOneToOne: true
            referencedRelation: "coches"
            referencedColumns: ["id"]
          },
        ]
      }
      limpieza_puntos: {
        Row: {
          activo: boolean
          coche_id: string | null
          created_at: string
          id: string
          nombre: string
          nombre_en: string
          orden: number
          pide_foto: boolean
          updated_at: string
          zona: string | null
        }
        Insert: {
          activo?: boolean
          coche_id?: string | null
          created_at?: string
          id?: string
          nombre: string
          nombre_en?: string
          orden?: number
          pide_foto?: boolean
          updated_at?: string
          zona?: string | null
        }
        Update: {
          activo?: boolean
          coche_id?: string | null
          created_at?: string
          id?: string
          nombre?: string
          nombre_en?: string
          orden?: number
          pide_foto?: boolean
          updated_at?: string
          zona?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "limpieza_puntos_coche_id_fkey"
            columns: ["coche_id"]
            isOneToOne: false
            referencedRelation: "coches"
            referencedColumns: ["id"]
          },
        ]
      }
      limpiezas: {
        Row: {
          coche_id: string
          comentario: string
          created_at: string
          estado: string
          id: string
          limpiado_en: string | null
          limpiado_por: string | null
          revisado_en: string | null
          revisado_por: string | null
          semana: string
          updated_at: string
        }
        Insert: {
          coche_id: string
          comentario?: string
          created_at?: string
          estado?: string
          id?: string
          limpiado_en?: string | null
          limpiado_por?: string | null
          revisado_en?: string | null
          revisado_por?: string | null
          semana: string
          updated_at?: string
        }
        Update: {
          coche_id?: string
          comentario?: string
          created_at?: string
          estado?: string
          id?: string
          limpiado_en?: string | null
          limpiado_por?: string | null
          revisado_en?: string | null
          revisado_por?: string | null
          semana?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "limpiezas_coche_id_fkey"
            columns: ["coche_id"]
            isOneToOne: false
            referencedRelation: "coches"
            referencedColumns: ["id"]
          },
        ]
      }
      limpieza_resultados: {
        Row: {
          created_at: string
          foto_en: string | null
          hecho: boolean
          limpieza_id: string
          punto_id: string
          ruta_foto: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          foto_en?: string | null
          hecho?: boolean
          limpieza_id: string
          punto_id: string
          ruta_foto?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          foto_en?: string | null
          hecho?: boolean
          limpieza_id?: string
          punto_id?: string
          ruta_foto?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "limpieza_resultados_limpieza_id_fkey"
            columns: ["limpieza_id"]
            isOneToOne: false
            referencedRelation: "limpiezas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "limpieza_resultados_punto_id_fkey"
            columns: ["punto_id"]
            isOneToOne: false
            referencedRelation: "limpieza_puntos"
            referencedColumns: ["id"]
          },
        ]
      }
      limpieza_eventos: {
        Row: {
          accion: string
          autor: string
          coche_nombre: string
          comentario: string
          fecha: string
          id: number
          limpieza_id: string
          semana: string
        }
        Insert: {
          accion: string
          autor?: string
          coche_nombre?: string
          comentario?: string
          fecha?: string
          id?: never
          limpieza_id: string
          semana: string
        }
        Update: {
          accion?: string
          autor?: string
          coche_nombre?: string
          comentario?: string
          fecha?: string
          id?: never
          limpieza_id?: string
          semana?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ajustar_existencia: {
        Args: { p_delta: number; p_id: string }
        Returns: number
      }
      editar_coche: {
        Args: { p_cambios: Json; p_id: string }
        Returns: undefined
      }
      en_limpieza: { Args: never; Returns: boolean }
      es_admin: { Args: never; Returns: boolean }
      es_usuario: { Args: never; Returns: boolean }
      fotos_caducadas: { Args: never; Returns: string[] }
      guardar_coche: {
        Args: {
          p_alias: string
          p_id: string | null
          p_ilustracion: string | null
          p_nombre: string
          p_nombre_en: string
          p_notas: string | null
          p_orden?: number | null
        }
        Returns: string
      }
      guardar_orden: {
        Args: { p_ids: string[]; p_tabla: string }
        Returns: undefined
      }
      latido: { Args: never; Returns: string }
      preparar_semana: { Args: never; Returns: number }
      puede_borrar_foto_limpieza: { Args: { p_ruta: string }; Returns: boolean }
      reasignar_limpieza: {
        Args: { p_limpieza: string; p_persona: string }
        Returns: undefined
      }
      semana_de: { Args: { p_dia: string }; Returns: string }
      vaciar_fotos: { Args: { rutas: string[] }; Returns: number }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
