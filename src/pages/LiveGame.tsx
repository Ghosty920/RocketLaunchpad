import { listen } from '@tauri-apps/api/event';
import { useEffect, useRef, useState } from 'react';
import LoadingSpinner from '../components/LoadingSpinner';
import StatsPage from './StatsPage';
import { getRankImage, getStats } from '../lib/accountStats';
import { lerpHsl } from '../lib/colors';
import LoadingDots from '../components/LoadingDots';

export type PartialPlayer = {
	Name: string;
	/** Epic|68412e6ddabe48fd8be9804e06c2056f|0 */
	PrimaryId: `${string}|${string}|${number}`;
};

type Payload = {
	MatchGuid: string;
	Players: (PartialPlayer & {
		Shortcut: number;
		TeamNum: number;
		Score: number;
		Goals: number;
		Shots: number;
		Assists: number;
		Saves: number;
		Touches: number;
		CarTouches: number;
		Demos: number;
		bHasCar?: boolean;
		Speed?: number;
		Boost?: number;
		bBoosting?: boolean;
		bOnGround?: boolean;
		bOnWall?: boolean;
		bPowersliding?: boolean;
		bDemolished?: boolean;
		/** Present if bDemolished is true */
		Attacker?: {
			Name: string;
			Shortcut: number;
			TeamNum: number;
		};
		bSupersonic?: boolean;
	})[];
	Game: {
		Teams: {
			Name: string;
			TeamNum: number;
			Score: number;
			/** RRGGBB */
			ColorPrimary: string;
			/** RRGGBB */
			ColorSecondary: string;
		}[];
		TimeSeconds: number;
		bOvertime: boolean;
		/** If in replay */
		Frame?: number;
		/** If in replay */
		Elapsed?: number;
		Ball: {
			Speed: number;
			TeamNum: number;
		};
		bReplay: boolean;
		bHasWinner: boolean;
		/** The team name */
		Winner: string;
		/** The developer format, e.g. Underwater_GRS_P */
		Arena: string;
		bHasTarget: boolean;
		Target?: {
			Name: string;
			Shortcut: number;
			TeamNum: number;
		};
	};
};

function getWinningTeam(payload: Payload): Payload['Game']['Teams'][number] {
	const teams = payload.Game.Teams.filter(t => t.Name === payload.Game.Winner);

	if (teams.length <= 1) {
		return teams[0] ?? payload.Game.Teams[0];
	}

	// In case 2 teams have the same name, we need to check the stats to determine the winner

	const teamStats = teams.map(team => {
		const players = payload.Players.filter(p => p.TeamNum === team.TeamNum);
		return {
			team,
			goals: team.Score,
			shots: players.reduce((sum, p) => sum + p.Shots, 0),
			score: players.reduce((sum, p) => sum + p.Score, 0),
		};
	});

	teamStats.sort((a, b) => {
		// Most goals
		if (a.goals !== b.goals) {
			return b.goals - a.goals;
		}
		// Most shots
		if (a.shots !== b.shots) {
			return b.shots - a.shots;
		}
		// Most combined player points
		if (a.score !== b.score) {
			return b.score - a.score;
		}
		// If all else fail, just return the first team
		return 0;
	});

	return teamStats[0].team;
}

const iconsOrder = [
	...Array.from({ length: 20 }, (_, i) => `s4-${i}`), // legacy icons, from unranked to old gc
	's15rank19', // gc1
	's15rank20', // gc2
	's15rank21', // gc3
	's15rank22', // ssl
].map(icon => `ranks/${icon}.png`);

/**
 * @returns [image, full name]
 */
function getHighestRank(stats: any): [string, string] {
	const playlists = stats?.segments?.filter((s: any) => s.type === 'playlist');
	let highest: [string, string] = ['s4-0', 'Unranked'];
	for (const playlist of playlists) {
		const metadata = playlist?.stats?.rating?.metadata;
		if (!metadata) continue;
		const rankIcon = metadata.iconUrl;
		if (!rankIcon) continue;
		const rankImage = getRankImage(rankIcon);
		const rankName = metadata.tierName;
		const rankDivision = playlist.stats.division?.metadata?.name;
		if (iconsOrder.indexOf(rankImage) > iconsOrder.indexOf(highest[0])) {
			// do not add a Division X if the rank is Unranked
			const divisionText = !rankImage.includes('s4-0') ? (rankDivision ?? '') : '';
			highest = [rankImage, `${rankName ?? ''} ${divisionText}`.trim()];
		}
	}
	return highest;
}

function PlayerLineStats({
	stats,
	player,
	background,
	error,
}: {
	stats: any;
	player: Payload['Players'][number];
	background: string;
	error: string | null;
}) {
	if (error)
		return (
			<div
				className='h-full leading-12 flex items-center text-red-500 font-medium text-lg'
				style={{ background, gridColumn: '3 / -1' }}
			>
				Error: {error}
			</div>
		);

	const overviewSegment = stats?.segments?.find((s: any) => s.type === 'overview');
	const wins = overviewSegment?.stats?.wins?.value ?? 0;
	const mvps = overviewSegment?.stats?.mVPs?.value ?? 0;
	const winMvpRatio = wins > 0 ? mvps / wins : 0;

	const winsColor =
		winMvpRatio >= 0.9
			? 'text-red-400'
			: winMvpRatio >= 0.8
				? 'text-orange-400'
				: winMvpRatio >= 0.7
					? 'text-amber-400'
					: winMvpRatio >= 0.6
						? 'text-yellow-200'
						: winMvpRatio >= 0.5
							? 'text-yellow-100'
							: 'text-white';

	// bonus if 0 shot, to make so 2/1 is the same as 1/0
	const goalsRatio = player.Shots > 0 ? player.Goals / player.Shots : player.Goals + 1;
	// using the sqrt makes so if you have for example a ratio of 2
	// it doesn't show a full blue color but something quite closer to green
	// issue: https://cdn.ghosty.im/images/rocket-launchpad_Cc7uOtX2hn.png (yes i'm that good ^^)
	const goalsColor =
		player.Shots === 0
			? player.Goals > 0
				? lerpHsl('#ff2222', '#22ff22', Math.sqrt(goalsRatio))
				: '#bbbbbb'
			: lerpHsl('#ff2222', '#22ff22', goalsRatio > 1 ? Math.sqrt(goalsRatio) : goalsRatio);

	return (
		<>
			<div className='h-full text-lg font-medium leading-12 text-neutral-400 text-center' style={{ background }}>
				Score: {player.Score}
			</div>
			<div className='h-full text-lg font-medium leading-12 text-center' style={{ background }}>
				<span style={{ color: goalsColor }}>{player.Goals}</span>/
				<span className='text-gray-400'>{player.Shots}</span> Goal{player.Goals > 1 ? 's' : ''}
			</div>
			{stats ? (
				<div className='h-full leading-12 text-center flex flex-col justify-center' style={{ background }}>
					<div className={`${winsColor} text-base font-medium`}>
						{wins} win{wins !== 1 ? 's' : ''}
					</div>
					<div className={`text-yellow-500/50 text-sm`}>
						{mvps} MVP{mvps !== 1 ? 's' : ''}
					</div>
				</div>
			) : (
				<div className='h-full w-full' style={{ background }}></div>
			)}
		</>
	);
}

function PlayerLine({
	team,
	player,
	switchPage,
}: {
	team: Payload['Game']['Teams'][number];
	player: Payload['Players'][number];
	switchPage: (page: React.ReactElement) => void;
}) {
	const [stats, setStats] = useState<any>(null);
	const [error, setError] = useState<string | null>(null);
	const [isBot, setIsBot] = useState<boolean>(false);

	const [highestRank, setHighestRank] = useState<[string, string] | null>(null);
	// only the latest request is allowed to update the state
	const requestRef = useRef(0);

	function fetchStats() {
		const requestId = ++requestRef.current;
		setError(null);

		if (player.PrimaryId.startsWith('Unknown')) setIsBot(true);
		else {
			getStats(player)
				.then(data => {
					if (requestId !== requestRef.current) return;
					setStats(data);
				})
				.catch((err: Error) => {
					if (requestId !== requestRef.current) return;
					console.error(err);
					setError(err.toString());
				});
		}
	}

	useEffect(() => {
		fetchStats();
		return () => {
			requestRef.current++;
		};
	}, [player.PrimaryId]);

	useEffect(() => {
		if (!stats) return;
		const highest = getHighestRank(stats);
		setHighestRank(highest);
	}, [stats]);

	const background = `linear-gradient(180deg, color-mix(in srgb, #${team.ColorPrimary}50 90%, white 10%) 0%, color-mix(in srgb, #${team.ColorPrimary}50 95%, black 5%) 30%)`;

	return (
		<div className='contents'>
			<div className='h-12 flex flex-col items-center justify-center' style={{ background }}>
				{!stats && !error && !isBot && <LoadingSpinner size={12 * 4} />}
				{stats && (
					<img src={highestRank?.[0]} title={highestRank?.[1]} className='w-10 h-10 hover:saturate-180' />
				)}
				{error && (
					<button
						className='w-10 h-10 bg-[linear-gradient(115deg,#74252c,#e45858,#e98b8b)] hover:bg-[linear-gradient(115deg,#a04b52,#f08989,#f1bbbb)]'
						style={{
							mask: `url("/icons/error.svg") center/contain no-repeat`,
							WebkitMask: `url("/icons/error.svg") center/contain no-repeat`,
						}}
						onClick={fetchStats}
					/>
				)}
				{isBot && (
					<div
						className='w-10 h-10 bg-[linear-gradient(132deg,#030712,#9ca3af,#e5e7eb)] hover:bg-[linear-gradient(135deg,#1f2937,#cbd5e1,#ffffff)]'
						style={{
							mask: `url("/icons/robot.svg") center/contain no-repeat`,
							WebkitMask: `url("/icons/robot.svg") center/contain no-repeat`,
						}}
					/>
				)}
			</div>
			<div
				className={`text-xl h-full leading-12 ${isBot ? 'cursor-default' : 'hover:underline cursor-pointer'}`}
				style={{ background }}
				onClick={() => !isBot && switchPage(<StatsPage account={player} />)}
			>
				{player.Name}
			</div>

			<PlayerLineStats stats={stats} player={player} background={background} error={error} />
		</div>
	);
}

const CACHE_TTL_MS = 60 * 1000;
type CachedState = {
	matchGuid: string | null;
	teams: Payload['Game']['Teams'] | null;
	players: Payload['Players'] | null;
	winner: number | null;
	timestamp: number;
};
let stateCache: CachedState | null = null;

export default function LiveGame({ switchPage }: { switchPage: (page: React.ReactElement) => void }) {
	const [matchGuid, setMatchGuid] = useState<string | null>(null);
	const [teams, setTeams] = useState<Payload['Game']['Teams'] | null>(null);
	const [players, setPlayers] = useState<Payload['Players'] | null>(null);
	const [winner, setWinner] = useState<number | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [isSlowLoading, setIsSlowLoading] = useState<boolean>(false);
	const stateRef = useRef({ matchGuid, teams, players, winner });

	useEffect(() => {
		stateRef.current = { matchGuid, teams, players, winner };
	}, [matchGuid, teams, players, winner]);

	useEffect(() => {
		const cachedState = stateCache && stateCache.timestamp + CACHE_TTL_MS > Date.now() ? stateCache : null;
		if (!cachedState) return;
		console.log('Restored cached live game state:', cachedState);

		setMatchGuid(cachedState?.matchGuid ?? null);
		setTeams(cachedState?.teams ?? null);
		setPlayers(cachedState?.players ?? null);
		setWinner(cachedState?.winner ?? null);
	}, []);

	useEffect(() => {
		const timeout = setTimeout(() => {
			setIsSlowLoading(true);
		}, 2000);
		return () => {
			clearTimeout(timeout);
		};
	}, []);

	useEffect(() => {
		const unlisten = listen<Payload>('stats-update', event => {
			const { Game, Players, MatchGuid } = event.payload;
			if (MatchGuid === '') return; // freeplay
			const matchChanged = MatchGuid !== stateRef.current.matchGuid;

			// team scores must be updated on every message
			setTeams(Game.Teams);

			// keep the players frozen once the match is over
			if (!Game.bHasWinner || matchChanged) {
				setPlayers(Players);
			}

			if (!Game.bHasWinner) {
				setWinner(null);
			}

			if (matchChanged) {
				setError(null);
				setWinner(null);
				setMatchGuid(MatchGuid);
				stateRef.current.matchGuid = MatchGuid;
			}

			if ((stateRef.current.winner === null || matchChanged) && Game.bHasWinner) {
				const winningTeam = getWinningTeam(event.payload);
				setWinner(winningTeam.TeamNum);
				console.log('Winner:', winningTeam.Name);
			}
			//
		})
			.then(unlisten => {
				setError(null);
				return unlisten;
			})
			.catch(err => {
				setError(`Failed to use Stats API: ${err}`);
				return Promise.reject(err);
			});
		return () => {
			unlisten.then(fn => fn());

			// set the cache
			stateCache = {
				...stateRef.current,
				timestamp: Date.now(),
			};
			console.log('Saved live game state:', stateCache);
		};
	}, []);

	return (
		<div className='m-6'>
			{teams?.map(team => (
				<div key={team.TeamNum} className='flex flex-col mb-6'>
					<div className='flex flex-row gap-4 mb-1'>
						<div
							className='font-nunito font-thin text-3xl leading-normal'
							style={{
								textShadow: `
									0 0 1px #${team.ColorPrimary},
									0 0 2px #${team.ColorPrimary},
									0 0 5px #${team.ColorPrimary},
									0 0 5px #${team.ColorPrimary},
									0 0 10px #${team.ColorPrimary},
									0 0 10px #${team.ColorPrimary}
								`,
							}}
						>
							{team.Score}
						</div>
						<div
							className='team-name relative font-bourgeois font-thin text-4xl'
							style={
								{
									'--team-color': `#${team.ColorPrimary}50`,
									textShadow: `
									0 0 2px #${team.ColorPrimary},
									0 0 5px #${team.ColorPrimary},
									0 0 10px #${team.ColorPrimary},
									0 0 10px #${team.ColorPrimary},
									-5px 0 10px #${team.ColorPrimary},
									5px 0 10px #${team.ColorPrimary}
								`,
								} as any
							}
						>
							{team.Name.toUpperCase()}
						</div>
					</div>
					{/* */}
					<div
						className='ml-4 gap-y-1.5 grid items-center'
						style={{ gridTemplateColumns: 'auto auto auto auto auto' }}
					>
						{players
							?.filter(p => p.TeamNum === team.TeamNum)
							.sort((a, b) => b.Score - a.Score)
							.map(player => (
								<PlayerLine
									key={player.PrimaryId}
									team={team}
									player={player}
									switchPage={switchPage}
								/>
							))}
					</div>
				</div>
			))}
			{(!teams || teams?.length === 0) && !error && (
				<>
					<LoadingDots number={9} />
					{isSlowLoading && (
						<>
							<p className='text-lg text-gray-400 mt-8'>
								If you don't see anything yet, either you're not in a match/replay,
							</p>
							<p className='text-lg text-gray-400'>
								or you may have to restart your game for API settings to apply.
							</p>
						</>
					)}
				</>
			)}
			{error && <div className='text-red-500 font-bold text-lg'>Error: {error}</div>}
		</div>
	);
}
