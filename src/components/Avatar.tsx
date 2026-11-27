import type { Member } from '../../shared/types.ts';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({
  member,
  size = 'md',
}: {
  member?: Pick<Member, 'name' | 'avatarColor'>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'xs'
      ? 'h-5 w-5 text-[10px]'
      : size === 'sm'
      ? 'h-7 w-7 text-xs'
      : size === 'lg'
      ? 'h-10 w-10 text-sm'
      : 'h-8 w-8 text-xs';

  return (
    <span
      className={`${sizeClass} inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white select-none`}
      style={{ backgroundColor: member?.avatarColor ?? '#64748b' }}
      title={member?.name}
    >
      {member ? getInitials(member.name) : '?'}
    </span>
  );
}
