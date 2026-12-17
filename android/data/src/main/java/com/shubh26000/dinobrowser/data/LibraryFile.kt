package com.shubh26000.dinobrowser.data

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class LibraryFile(private val file: File, private val key: (allowCreate: Boolean) -> SecretKey) {
    private val backup = File(file.path + ".bak")
    private val temporary = File(file.path + ".tmp")
    private val temporaryBackup = File(file.path + ".bak.tmp")
    private var primaryValid = false

    fun read(): BrowserData {
        primaryValid = false
        if (!file.exists() && !backup.exists()) return BrowserData()
        val secret = key(false)
        val primary = runCatching { readFile(file, secret) }
        primary.exceptionOrNull()?.let { if (it is NewerBrowserDataException) throw it }
        primary.getOrNull()?.let {
            primaryValid = true
            return it
        }
        return try {
            readFile(backup, secret)
        } catch (error: NewerBrowserDataException) {
            throw error
        } catch (error: Exception) {
            throw IOException("Dino could not read the library or its backup.", error)
        }
    }

    fun write(value: BrowserData, retainPrevious: Boolean = true) {
        val secret = key(!file.exists() && !backup.exists())
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secret)
        check(cipher.iv.size == 12)
        cipher.updateAAD(header)
        val encrypted = header + cipher.iv + cipher.doFinal(BrowserDataCodec.encode(value))
        if (encrypted.size > MAX_BYTES) throw IOException("The Dino library exceeds its size limit.")
        try {
            syncWrite(temporary, encrypted)
            if (!retainPrevious) {
                // A clear-data operation must not recover the deleted records from a backup.
                if (!primaryValid && backup.exists()) {
                    // After recovery the backup is the only good copy. Keep it readable
                    // as the primary until the cleared library can be committed.
                    replace(backup, file)
                    primaryValid = true
                } else {
                    Files.deleteIfExists(backup.toPath())
                }
            } else if (primaryValid && file.exists()) {
                syncWrite(temporaryBackup, file.readBytes())
                replace(temporaryBackup, backup)
            }
            replace(temporary, file)
            primaryValid = true
        } finally {
            temporary.delete()
            temporaryBackup.delete()
        }
    }

    private fun readFile(source: File, secret: SecretKey): BrowserData {
        if (source.length() !in (header.size + 12 + 16L)..MAX_BYTES.toLong()) {
            throw IOException("Invalid Dino library length.")
        }
        val encrypted = source.readBytes()
        if (!encrypted.copyOfRange(0, header.size).contentEquals(header)) {
            throw IOException("Invalid Dino library header.")
        }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val envelopeStart = header.size + 12
        val nonce = encrypted.copyOfRange(header.size, envelopeStart)
        cipher.init(Cipher.DECRYPT_MODE, secret, GCMParameterSpec(128, nonce))
        cipher.updateAAD(header)
        return BrowserDataCodec.decode(cipher.doFinal(encrypted, envelopeStart, encrypted.size - envelopeStart))
    }

    private fun replace(from: File, destination: File) {
        Files.move(from.toPath(), destination.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
    }

    private fun syncWrite(target: File, bytes: ByteArray) {
        FileOutputStream(target).use {
            it.write(bytes)
            it.fd.sync()
        }
    }

    private companion object {
        val header = byteArrayOf(68, 73, 78, 79, 1)
        const val MAX_BYTES = 16 * 1024 * 1024
    }
}
