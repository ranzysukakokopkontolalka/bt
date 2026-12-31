import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason
} from '@whiskeysockets/baileys'
import { Boom } from '@hapi/boom'
import axios from 'axios'
import sharp from 'sharp'
import { removeBackgroundFromImageBase64 } from 'remove.bg'
import { ownerNumber, botNumber, botName, removeBgApiKey } from './config.js'
import { exec } from 'child_process'
import fs from 'fs'

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth')

  const sock = makeWASocket({
    auth: state
  })

  sock.ev.on('creds.update', saveCreds)

  let pairingCodeRequested = false

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect } = update

    console.log('🔄 Connection update:', connection)

    if (connection === 'open') {
      console.log('✅ Koneksi WA terbuka!')

      if (!state.creds.me && !pairingCodeRequested) {
        pairingCodeRequested = true
        console.log('📱 MEMINTA KODE PAIRING DARI NOMOR YANG ADA DI config.js...')

        try {
          const kodePairing = await sock.requestPairingCode(botNumber.trim())
          console.log(`\n🔑 KODE PAIRING KAMU: ${kodePairing}`)
          console.log('👉 Buka WhatsApp HP → Setelan → Perangkat Tertaut → Hubungkan dengan nomor telepon')
        } catch (err) {
          console.error('❌ Gagal mendapatkan kode pairing:', err?.message || err)
          pairingCodeRequested = false
        }
      }
    }

    if (connection === 'close') {
      const shouldReconnect =
        (lastDisconnect.error instanceof Boom)?.output?.statusCode !==
        DisconnectReason.loggedOut

      console.log(
        '\n🔌 Koneksi terputus, mencoba menyambung kembali:',
        shouldReconnect
      )

      if (shouldReconnect) {
        startBot()
      }
    }
  })

  sock.ev.on('messages.upsert', async (m) => {
    const pesan = m.messages[0]

    if (!pesan.key.fromMe && pesan.message) {
      const pengirim = pesan.key.remoteJid
      const teks =
        pesan.message.conversation || pesan.message.extendedTextMessage?.text
      const gambar = pesan.message.imageMessage

      if (!teks && !gambar) return

      const cmd = teks?.toLowerCase()

      if (cmd === '.menu' || cmd === '.help') {
        const menu = `*${botName}*

🎮 *PERMAINAN*
.tebakangka
.lemparkoin
.dadu

🖼️ *GAMBAR*
.jpgtopng
.removebg (kirim gambar + ketik .removebg)

💻 *SISTEM (KHUSUS OWNER)*
.ipconfig
.ping

👥 *GRUP & CHANNEL (KHUSUS OWNER)*
.creategrup [nama]
.createchannel [nama]
`
        await sock.sendMessage(pengirim, { text: menu })
      }

      if (cmd === '.tebakangka') {
        const angkaRahasia = Math.floor(Math.random() * 10) + 1
        global.tebak = global.tebak || {}
        global.tebak[pengirim] = angkaRahasia
        await sock.sendMessage(pengirim, {
          text: 'Saya sudah memilih angka 1-10, coba tebak!'
        })
      }

      if (!teks?.startsWith('.') && global.tebak && global.tebak[pengirim]) {
        const tebakan = parseInt(teks)
        if (!isNaN(tebakan)) {
          if (tebakan === global.tebak[pengirim]) {
            await sock.sendMessage(pengirim, { text: '✅ BENAR! Kamu menang!' })
            delete global.tebak[pengirim]
          } else {
            await sock.sendMessage(pengirim, { text: '❌ Salah, coba lagi!' })
          }
        }
      }

      if (cmd === '.lemparkoin') {
        const pilihan = ['👑 ANGKA', '🪙 GAMBAR']
        const hasil = pilihan[Math.floor(Math.random() * pilihan.length)]
        await sock.sendMessage(pengirim, {
          text: `Hasil lempar koin: ${hasil}`
        })
      }

      if (cmd === '.dadu') {
        const dadu = Math.floor(Math.random() * 6) + 1
        await sock.sendMessage(pengirim, { text: `🎲 Hasil dadu: ${dadu}` })
      }

      const isOwner = pengirim.includes(ownerNumber)

      if (isOwner) {
        if (cmd === '.ipconfig') {
          exec('ipconfig', async (err, stdout) => {
            if (!err) {
              await sock.sendMessage(pengirim, { text: stdout })
            } else {
              await sock.sendMessage(pengirim, {
                text: 'Gagal mengambil data ipconfig!'
              })
            }
          })
        }

        if (cmd.startsWith('.ping')) {
          exec('ping 8.8.8.8', async (err, stdout) => {
            if (!err) {
              await sock.sendMessage(pengirim, { text: stdout })
            } else {
              await sock.sendMessage(pengirim, { text: 'Ping gagal!' })
            }
          })
        }

        if (cmd.startsWith('.creategrup ')) {
          const namaGrup = teks.replace('.creategrup ', '')
          const grup = await sock.groupCreate(namaGrup, [
            ownerNumber + '@s.whatsapp.net'
          ])
          await sock.sendMessage(pengirim, {
            text: `✅ Grup berhasil dibuat!\nNama: ${namaGrup}\nID: ${grup.id}`
          })
        }

        if (cmd.startsWith('.createchannel ')) {
          const namaChannel = teks.replace('.createchannel ', '')
          const channel = await sock.newsletterCreate(namaChannel, 'Channel dibuat oleh bot')
          await sock.sendMessage(pengirim, {
            text: `✅ Channel berhasil dibuat!\nNama: ${namaChannel}\nID: ${channel.id}`
          })
        }
      }
    }
  })
}

startBot()
