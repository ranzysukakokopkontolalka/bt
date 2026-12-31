import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  delay
} from '@whiskeysockets/baileys'
import { Boom } from '@hapi/boom'
import random from 'random'
import axios from 'axios'
import sharp from 'sharp'
import { removeBackgroundFromImageBase64 } from 'remove.bg'
import { ownerNumber, botName, removeBgApiKey } from './config.js'
import { exec } from 'child_process'
import fs from 'fs'

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('auth')
  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: true
  })

  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update
    if (connection === 'close') {
      const shouldReconnect = (lastDisconnect.error instanceof Boom)?.output?.statusCode !== DisconnectReason.loggedOut
      console.log('Koneksi terputus, mencoba menyambung kembali:', shouldReconnect)
      if (shouldReconnect) startBot()
    } else if (connection === 'open') {
      console.log('✅ Bot Berhasil Terhubung!')
    }
  })

  sock.ev.on('messages.upsert', async m => {
    const pesan = m.messages[0]
    if (!pesan.key.fromMe && pesan.message) {
      const pengirim = pesan.key.remoteJid
      const teks = pesan.message.conversation || pesan.message.extendedTextMessage?.text
      const gambar = pesan.message.imageMessage

      if (!teks && !gambar) return
      const cmd = teks?.toLowerCase()

      // ===================== MENU UTAMA =====================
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

👥 *GRUP & CHANNEL*
.creategrup [nama]
.createchannel [nama]

👑 *ADMIN*
.setadmin [nomor]
`
        await sock.sendMessage(pengirim, { text: menu })
      }

      // ===================== PERMAINAN =====================
      if (cmd === '.tebakangka') {
        const angkaRahasia = random.int(1, 10)
        global.tebak = global.tebak || {}
        global.tebak[pengirim] = angkaRahasia
        await sock.sendMessage(pengirim, { text: 'Saya sudah memilih angka 1-10, coba tebak!' })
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
        const hasil = random.choice(['👑 ANGKA', '🪙 GAMBAR'])
        await sock.sendMessage(pengirim, { text: `Hasil lempar koin: ${hasil}` })
      }

      if (cmd === '.dadu') {
        const dadu = random.int(1, 6)
        await sock.sendMessage(pengirim, { text: `🎲 Hasil dadu: ${dadu}` })
      }

      // ===================== KHUSUS OWNER =====================
      const isOwner = pengirim.includes(ownerNumber)
      if (isOwner) {
        if (cmd === '.ipconfig') {
          exec('ipconfig', async (err, stdout) => {
            if (!err) await sock.sendMessage(pengirim, { text: stdout })
            else await sock.sendMessage(pengirim, { text: 'Gagal mengambil data ipconfig!' })
          })
        }

        if (cmd.startsWith('.ping')) {
          exec('ping 8.8.8.8', async (err, stdout) => {
            if (!err) await sock.sendMessage(pengirim, { text: stdout })
            else await sock.sendMessage(pengirim, { text: 'Ping gagal!' })
          })
        }

        // Create Grup
        if (cmd.startsWith('.creategrup ')) {
          const namaGrup = teks.replace('.creategrup ', '')
          const grup = await sock.groupCreate(namaGrup, [ownerNumber + '@s.whatsapp.net'])
          await sock.sendMessage(pengirim, { text: `✅ Grup berhasil dibuat!\nNama: ${namaGrup}\nID: ${grup.id}` })
        }

        // Create Channel
        if (cmd.startsWith('.createchannel ')) {
          const namaChannel = teks.replace('.createchannel ', '')
          const channel = await sock.newsletterCreate(namaChannel, 'Channel dibuat oleh bot')
          await sock.sendMessage(pengirim, { text: `✅ Channel berhasil dibuat!\nNama: ${namaChannel}\nID: ${channel.id}` })
        }
      }
    }
  })
}

startBot()
