import { Link } from 'react-router-dom';
import type { User } from '@supabase/supabase-js';

interface UserBadgeProps {
	user: User;
	onSignOut: () => void;
}

export default function UserBadge({ user, onSignOut }: UserBadgeProps) {
	return (
		<div className='flex items-center gap-3'>
			<Link
				to='/history'
				className='text-gray-400 hover:text-white text-sm transition-colors'
			>
				History
			</Link>
			<div className='flex items-center gap-2'>
				<div className='w-7 h-7 rounded-full bg-teal-500 flex items-center justify-center text-xs font-bold text-white'>
					{(user.email ?? '?')[0].toUpperCase()}
				</div>
				<span className='text-gray-400 text-sm hidden sm:block'>
					{user.email}
				</span>
			</div>
			<button
				onClick={onSignOut}
				className='text-gray-500 hover:text-white text-sm transition-colors'
			>
				Sign out
			</button>
		</div>
	);
}
