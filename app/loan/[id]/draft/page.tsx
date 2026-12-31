// app/loan/[id]/draft/page.tsx
// Pro 사용자 전용 — loan 정책 신청서 초안.
// welfare 와 동일 패턴 — 자영업자 wedge 의 핵심 진입 (정책자금 신청서).

import { redirect, notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { requireTier } from '@/lib/subscription';
import { generateApplicationDraft, type UserDraftProfile } from '@/lib/application-draft';
import { ApplicationDraftView } from '@/components/application-draft-view';
import type { BusinessProfile } from '@/lib/eligibility/business-match';
import type {
  BusinessIndustry,
  BusinessRevenue,
  BusinessEmployee,
  BusinessType,
} from '@/lib/profile-options';
import { LOAN_EXCLUDED_FILTER } from '@/lib/listing-sources';
import { applicationCloseTime, applicationStatus } from '@/lib/policy/application-deadline';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Pro 신청서 초안 — keepioo',
  robots: { index: false, follow: false },
};

type Props = { params: Promise<{ id: string }> };

export default async function LoanDraftPage({ params }: Props) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/loan/${id}/draft`);

  // 저장된 초안 주소로 들어와도 종료된 상품이면 결제 안내 전에 상세 화면으로 돌려보냅니다.
  const { data: program } = await supabase.from('loan_programs')
    .select('id, title, description, eligibility, apply_method, apply_url, category, source, benefit_tags, source_code, source_id, source_url, apply_end')
    .not('source_code', 'in', LOAN_EXCLUDED_FILTER)
    .not('is_hidden', 'is', true)
    .eq('id', id)
    .single();
  if (!program) notFound();
  const endedNotice = (program.source_code === 'kinfa' || program.source_code === 'fsc')
    && program.source_id === '303' && program.source === '경남신용보증재단'
    && program.source_url === 'https://www.bizinfo.go.kr/see/seeh/selectSmesPblancView.do?pblancId=PBLN_000000000110103';
  const closesAt = applicationCloseTime(program.apply_end, program.apply_method);
  if (endedNotice || program.title.startsWith('[과거 상품]') || applicationStatus(program.apply_end, closesAt).isClosed) {
    redirect(`/loan/${program.id}`);
  }

  const tier = await requireTier(user.id, 'pro');
  if (!tier) redirect(`/pricing?gate=pro&from=draft`);
  const [{ data: profile }, { data: business }] = await Promise.all([
    supabase
      .from('user_profiles')
      .select('age_group, region, district, occupation, income_level, household_types')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('business_profiles')
      .select(
        'industry, revenue_scale, employee_count, business_type, established_date, region, district',
      )
      .eq('user_id', user.id)
      .maybeSingle(),
  ]);

  const businessProfile: BusinessProfile | null = business
    ? {
        industry: (business.industry ?? null) as BusinessIndustry | null,
        revenue_scale: (business.revenue_scale ?? null) as BusinessRevenue | null,
        employee_count: (business.employee_count ?? null) as BusinessEmployee | null,
        business_type: (business.business_type ?? null) as BusinessType | null,
        established_date: business.established_date ?? null,
        region: business.region ?? null,
        district: business.district ?? null,
      }
    : null;

  const userProfile: UserDraftProfile = {
    email: user.email ?? null,
    age_group: profile?.age_group ?? null,
    region: profile?.region ?? null,
    district: profile?.district ?? null,
    occupation: profile?.occupation ?? null,
    income_level: profile?.income_level ?? null,
    household_types: profile?.household_types ?? [],
    business: businessProfile,
  };

  const draft = generateApplicationDraft(program, userProfile);

  return <ApplicationDraftView draft={draft} programType="loan" programId={id} />;
}
