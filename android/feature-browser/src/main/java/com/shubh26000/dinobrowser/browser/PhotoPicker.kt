package com.shubh26000.dinobrowser.browser

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.AtomicFile
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private fun photoFile(context: Context) = File(context.noBackupFilesDir, "start-photo.jpg")

internal suspend fun removeStartPhoto(context: Context) = withContext(Dispatchers.IO) { AtomicFile(photoFile(context)).delete() }

internal fun readWallpaper(context: Context, resource: Int, options: BitmapFactory.Options): Bitmap? = BitmapFactory.decodeResource(context.resources, resource, options)
