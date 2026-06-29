import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import RoleModelsClient from '@/components/role-models/RoleModelsClient'

export default async function RoleModelsPage() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const [{ data: roleModels }, { data: suggestions }, { data: profileData }] = await Promise.all([
    supabase
      .from('role_models')
      .select('*')
      .eq('user_id', user.id)
      .order('added_at', { ascending: false }),
    supabase
      .from('suggested_role_models')
      .select('*')
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .order('suggested_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('follower_filter_min, follower_filter_max')
      .eq('id', user.id)
      .single(),
  ])

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pData = profileData as any

  return (
    <RoleModelsClient
      initialRoleModels={roleModels ?? []}
      initialSuggestions={suggestions ?? []}
      initialFilterMin={pData?.follower_filter_min ?? null}
      initialFilterMax={pData?.follower_filter_max ?? null}
    />
  )
}
