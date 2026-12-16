import { useEffect, useState } from 'react'
import { Mail, Phone } from 'lucide-react'
import Avatar from './Avatar.jsx'
import LoadingSkeleton from './LoadingSkeleton.jsx'
import { currentExcom } from '../data/excom.js'
import { getExcomProfiles } from '../lib/mockPhotoStore.js'

export default function ClubExcom({ club }) {
  const [profiles, setProfiles] = useState(null)
  const members = ['mahe-bengaluru-toastmasters-club', 'mahe-bengaluru'].includes(club.id) ? currentExcom : null

  useEffect(() => {
    if (!members) return
    let active = true
    getExcomProfiles(club.id).then((records) => { if (active) setProfiles(records) })
    return () => { active = false }
  }, [club.id, members])

  return (
    <section id="excom" className="mx-auto max-w-6xl scroll-mt-[var(--club-anchor-offset,9rem)] px-4 pb-14 sm:px-6 min-h-[calc(100svh-var(--club-anchor-offset,9rem))]">
      <h2 className="text-2xl font-bold text-ink sm:text-3xl">Meet Our ExCom</h2>
      <p className="mt-1 text-sm text-ink/60">
        The current executive committee running the club this term.
      </p>
      {members && <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        Term: July 2026 – December 2026
      </span>}

      {!members ? (
        <p className="mt-4 text-sm text-ink/60">This club hasn’t published its ExCom roster yet.</p>
      ) : profiles === null ? <LoadingSkeleton compact layout="card-grid" label="Loading ExCom" /> : (
        <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {members.map((member) => {
            const profile = profiles[member.id]
            const name = profile?.displayName || member.name
            const hasContact = profile?.phone || profile?.email

            return (
              <div
                key={member.id}
                className="rounded-3xl border border-accent/30 bg-white p-5 shadow-sm shadow-primary/5"
              >
                <div className="flex items-center gap-3">
                  {profile?.photoUrl ? (
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full">
                      <img
                        src={profile.photoUrl}
                        alt={name}
                        className="h-full w-full object-cover"
                        style={{
                          objectPosition: profile.photoPosition ?? '50% 50%',
                          transform: `scale(${(profile.photoZoom ?? 100) / 100})`,
                          transformOrigin: profile.photoPosition ?? '50% 50%',
                        }}
                      />
                    </div>
                  ) : (
                    <Avatar name={name} size={64} />
                )}
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{name}</p>
                  <p className="truncate text-sm font-medium text-primary">{member.role}</p>
                </div>
              </div>

              {profile?.bio && (
                <p className="mt-4 text-xs leading-relaxed text-ink/60">{profile.bio}</p>
              )}

              {hasContact && (
                <div className="mt-4 space-y-1.5 border-t border-accent/20 pt-4 text-xs text-ink/60">
                  {profile.phone && (
                    <p className="flex items-center gap-1.5">
                      <Phone size={13} className="shrink-0 text-primary" />
                      {profile.phone}
                    </p>
                  )}
                  {profile.email && (
                    <p className="flex items-center gap-1.5">
                      <Mail size={13} className="shrink-0 text-primary" />
                      {profile.email}
                    </p>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      )}
    </section>
  )
}
