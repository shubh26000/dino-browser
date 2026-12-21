package com.shubh26000.dinobrowser.data

import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

internal object PortableBackup {
    private val magic = "DINOBACK1".toByteArray(Charsets.US_ASCII)
    private val links = "DINOLINK1".toByteArray(Charsets.US_ASCII)
    private val random = SecureRandom()
    const val MAX_BYTES = 24 * 1024 * 1024

    fun encrypt(plain: ByteArray, password: CharArray, bookmarksOnly: Boolean = false): ByteArray {
        val prefix = if (bookmarksOnly) links else magic
        require(password.size >= 8)
        require(plain.size <= MAX_BYTES - 64)
        val salt = ByteArray(16).also(random::nextBytes)
        val iv = ByteArray(12).also(random::nextBytes)
        val header = prefix + salt + iv
        return header + cipher(Cipher.ENCRYPT_MODE, password, salt, iv, header).doFinal(plain)
    }

    fun decrypt(file: ByteArray, password: CharArray, bookmarksOnly: Boolean = false): ByteArray {
        val prefix = if (bookmarksOnly) links else magic
        val offset = prefix.size + 28
        require(file.size in (offset + 16)..MAX_BYTES && file.copyOfRange(0, prefix.size).contentEquals(prefix))
        val salt = file.copyOfRange(magic.size, magic.size + 16)
        val iv = file.copyOfRange(magic.size + 16, offset)
        return cipher(Cipher.DECRYPT_MODE, password, salt, iv, file.copyOfRange(0, offset)).doFinal(file, offset, file.size - offset)
    }

    private fun cipher(mode: Int, password: CharArray, salt: ByteArray, iv: ByteArray, header: ByteArray): Cipher {
        val spec = PBEKeySpec(password, salt, 600_000, 256)
        val derived = try {
            SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
        } finally {
            spec.clearPassword()
        }
        return try {
            Cipher.getInstance("AES/GCM/NoPadding").apply {
                init(mode, SecretKeySpec(derived, "AES"), GCMParameterSpec(128, iv))
                updateAAD(header)
            }
        } finally {
            derived.fill(0)
        }
    }
}
