import test from 'node:test'
import assert from 'node:assert/strict'
import { productionDatabase } from './helpers/productionDatabase.mjs'

test('sent agenda updates reach approved club recipients with exact changes and private read state', async () => {
  const db = await productionDatabase()
  const identities = ['vpe', 'member', 'tmod', 'pending', 'outsider', 'guest', 'late-guest']
  const email = (name) => `${name}@example.invalid`
  const uid = (name) => `00000000-0000-4000-8000-00000000000${identities.indexOf(name) + 1}`
  try {
    await db.exec(`insert into clubs(id,name,status,president_email) values
      ('notice-a','Notice Club','approved','president@example.invalid'),
      ('notice-b','Other Club','approved','other@example.invalid');
      insert into president_verifications(name,email,status) values('President','president@example.invalid','approved');
      insert into excom_appointments(role,name,email,appointed_by_email,club_id)
        values('VPE','VPE','vpe@example.invalid','president@example.invalid','notice-a');
      insert into member_signups(name,email,status,club_id) values
        ('VPE','vpe@example.invalid','approved','notice-a'),
        ('Member','member@example.invalid','approved','notice-a'),
        ('TMOD','tmod@example.invalid','approved','notice-a'),
        ('Pending','pending@example.invalid','pending','notice-a'),
        ('Outsider','outsider@example.invalid','approved','notice-b');
      insert into meetings(club_id,label,meeting_date)
        values('notice-a','Meeting 42',current_date+7);`)
    for (const name of identities.filter((name) => name !== 'late-guest')) {
      await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())', [uid(name), email(name)])
    }
    const [{ id }] = (await db.query("select id from meetings where label='Meeting 42'")).rows
    await db.query(`insert into meeting_role_assignments(meeting_id,club_id,role_id,status,taken_by_name,taken_by_email)
      values($1,'notice-a','tmod','auto','TMOD',$2),($1,'notice-a','grammarian','auto','TMOD',$2),($1,'notice-a','saa','auto','TMOD',$2)`, [id,email('tmod')])
    await db.query(`insert into meeting_guests(meeting_id,club_id,designation,name,email) values
      ($1,'notice-a','Guest','Guest',$2),
      ($1,'notice-a','Guest','Late guest',$3),
      ($1,'notice-a','TM','Member also invited',$4)`, [id,email('guest'),email('late-guest'),email('member')])

    async function identity(name, role = 'authenticated') {
      await db.exec('reset role')
      await db.query("select set_config('request.jwt.claims',$1,false)", [
        JSON.stringify({ sub:uid(name), email:email(name), role }),
      ])
      await db.exec(`set role ${role}`)
    }
    const notices = () => db.query('select * from agenda_notifications order by id')
    const draft = { meeting_id:id, club_id:'notice-a', date_label:'Fixture', theme:'Growth',
      word_of_day:'Resolve', meaning:'Determination', meeting_mode:'Hybrid', venue:'Room A',
      meeting_link:'https://example.invalid/old', items:[{ id:'one', segment:'Welcome' }] }
    const original = { theme:draft.theme, wordOfDay:draft.word_of_day, meaning:draft.meaning,
      meetingMode:draft.meeting_mode, venue:draft.venue, meetingLink:draft.meeting_link }
    const publish = (row, previous = original) => db.query('select save_agenda_draft($1,$2)', [row,previous])
    await identity('vpe')
    await publish(draft)
    assert.equal((await notices()).rows.length, 0)
    const sent = { ...draft, sent_at:'2026-12-13T12:00:00Z', sent_snapshot:draft.items }
    await publish(sent)
    await publish(sent)
    assert.equal((await notices()).rows.length, 1, 'publishing retry must not send duplicate notices')

    await identity('tmod')
    await db.query("select save_role_agenda_details($1,'tmod','Community','')", [id])
    await db.query("select save_role_agenda_details($1,'grammarian','Curiosity','Desire to learn')", [id])
    await db.query("select save_saa_agenda_details($1,'Hybrid','https://example.invalid/new','Room B')", [id])
    await db.query("select save_saa_agenda_details($1,'Hybrid','https://example.invalid/new','Room B')", [id])

    await identity('vpe')
    // A stale editor saves an unrelated change without its original sent marker.
    await publish({ ...draft, others:'Updated row notes' })
    const [current] = (await db.query('select sent_at, theme, venue from agendas where meeting_id=$1', [id])).rows
    assert.ok(current.sent_at)
    assert.equal(current.theme, 'Community')
    assert.equal(current.venue, 'Room B')
    assert.equal((await notices()).rows.length, 4)
    await publish({ ...draft, theme:'Community', venue:'', word_of_day:'Curiosity',
      meaning:'Desire to learn', meeting_link:'https://example.invalid/new' }, {
      theme:'Community', wordOfDay:'Curiosity', meaning:'Desire to learn',
      meetingMode:'Hybrid', venue:'Room B', meetingLink:'https://example.invalid/new',
    })

    await identity('member')
    const inbox = (await notices()).rows
    assert.equal(inbox.length, 5)
    assert.ok(inbox.every((notice) => notice.meeting_id === id && notice.recipient_id === uid('member')))
    assert.match(inbox[0].message, /Agenda sent for Meeting 42/)
    assert.match(inbox[1].message, /Theme changed from “Growth” to “Community”/)
    assert.match(inbox[2].message, /Word of the Day changed from “Resolve” to “Curiosity”/)
    assert.match(inbox[3].message, /Meeting link changed from “https:\/\/example.invalid\/old” to “https:\/\/example.invalid\/new”\nVenue changed from “Room A” to “Room B”/)
    assert.match(inbox[4].message, /Venue removed \(was: Room B\)/)
    await db.query('update agenda_notifications set read=true')
    assert.ok((await notices()).rows.every((notice) => notice.read))
    await assert.rejects(db.query("update agenda_notifications set message='spoof'"), /permission denied/)
    await assert.rejects(db.query("insert into agenda_notifications(message) values('spoof')"), /permission denied/)

    await identity('vpe')
    assert.ok((await notices()).rows.every((notice) => !notice.read))
    await db.exec('reset role')
    await db.query("update member_signups set status='rejected' where email=$1", [email('member')])
    // The member loses the club route but still holds a meeting invitation.
    await identity('member')
    assert.equal((await notices()).rows.length, 5)
    for (const name of ['pending', 'outsider']) {
      await identity(name)
      assert.equal((await notices()).rows.length, 0, name)
    }
    await db.exec('reset role')
    const [{ id: hidden }] = (await db.query("insert into meetings(club_id,label,meeting_date) values('notice-a','Hidden meeting',current_date+14) returning id")).rows
    await publish({ ...sent, meeting_id:hidden })
    const [{ id: foreignNotice }] = (await db.query('select id from agenda_notifications where meeting_id=$1 limit 1', [hidden])).rows

    await identity('guest')
    const guestInbox = (await notices()).rows
    assert.equal(guestInbox.length, 5)
    assert.ok(guestInbox.every((notice) => notice.meeting_id === id && notice.guest_invitation_id))
    assert.equal(guestInbox[3].message, inbox[3].message)
    assert.equal((await db.query('select * from agenda_notifications where meeting_id=$1', [hidden])).rows.length, 0)
    assert.equal((await db.query('update agenda_notifications set read=true where id=$1 returning id', [foreignNotice])).rows.length, 0)
    await db.query('update agenda_notifications set read=true')
    assert.ok((await notices()).rows.every((notice) => notice.read))
    await assert.rejects(db.query("update agenda_notifications set message='spoof'"), /permission denied/)

    await db.exec('reset role')
    await db.query('insert into auth.users(id,email) values($1,$2)', [uid('late-guest'), email('late-guest')])
    await identity('late-guest')
    assert.equal((await notices()).rows.length, 0, 'unconfirmed guests cannot see invitations')
    await db.exec('reset role')
    await db.query('update auth.users set email_confirmed_at=now() where id=$1', [uid('late-guest')])
    await identity('late-guest')
    const lateInbox = (await notices()).rows
    assert.equal(lateInbox.length, 5, 'delivery starts from the invitation before first sign-in')
    assert.ok(lateInbox.every((notice) => !notice.read), 'guest read state is private')
    await db.exec('reset role')
    const [{ id: revoked }] = (await db.query('update meeting_guests set revoked_at=now() where meeting_id=$1 and email=$2 returning id',
      [id,email('guest')])).rows
    await identity('guest')
    assert.equal((await notices()).rows.length, 0, 'revocation hides previously delivered notices')
    assert.equal((await db.query('update agenda_notifications set read=false returning id')).rows.length, 0)
    await db.exec('reset role')
    await db.query("update agendas set theme='After revocation' where meeting_id=$1", [id])
    assert.equal((await db.query('select * from agenda_notifications where guest_invitation_id=$1', [revoked])).rows.length, 5,
      'revoked invitations receive no further copies')
    await identity('member', 'anon')
    await assert.rejects(notices(), /permission denied/)
  } finally {
    await db.close()
  }
})
