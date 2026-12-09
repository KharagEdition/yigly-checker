package com.kharagedition.yiglychecker.keyboard.ime

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.util.Log
import com.kharagedition.yiglychecker.keyboard.core.KeyboardPhoto
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream

/**
 * The "Use my photo" copy on disk. The app's picker hands over a `content://` uri from the system
 * photo picker (no storage permission); the photo is decoded, scaled down, turned upright and saved
 * again as a JPEG in `filesDir/keyboard/`. Saving it again drops the original's metadata (place,
 * camera, time). The file is private to the app, excluded from backup and device transfer
 * (`data_extraction_rules.xml`), and never uploaded.
 */
object KeyboardPhotoStore {
    private const val TAG = "YiglyKeyboard"
    private const val JPEG_QUALITY = 88

    fun file(context: Context): File =
        File(File(context.applicationContext.filesDir, KeyboardPhoto.DIRECTORY), KeyboardPhoto.FILE_NAME)

    fun exists(context: Context): Boolean = file(context).isFile

    /** Copies the photo at [uri]. False when it cannot be read as a picture; the old copy is then kept. */
    suspend fun importFrom(context: Context, uri: Uri): Boolean = withContext(Dispatchers.IO) {
        val resolver = context.applicationContext.contentResolver
        try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) } ?: return@withContext false
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@withContext false
            val options = BitmapFactory.Options().apply { inSampleSize = KeyboardPhoto.sampleSize(bounds.outWidth, bounds.outHeight) }
            val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) } ?: return@withContext false
            val orientation = resolver.openInputStream(uri)?.use {
                ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
            } ?: ExifInterface.ORIENTATION_NORMAL
            val upright = rotate(decoded, KeyboardPhoto.rotationFor(orientation))
            val target = file(context)
            target.parentFile?.mkdirs()
            // Written beside the old copy and swapped in, so a failure never leaves half a file.
            val temp = File(target.parentFile, "${KeyboardPhoto.FILE_NAME}.tmp")
            FileOutputStream(temp).use { upright.compress(Bitmap.CompressFormat.JPEG, JPEG_QUALITY, it) }
            if (upright !== decoded) upright.recycle()
            decoded.recycle()
            temp.renameTo(target) || run { temp.delete(); false }
        } catch (e: Exception) {
            // No uri or file name in the log: only that it failed.
            Log.w(TAG, "Keyboard photo not copied: ${e.javaClass.simpleName}")
            false
        } catch (e: OutOfMemoryError) {
            Log.w(TAG, "Keyboard photo too large to copy")
            false
        }
    }

    fun delete(context: Context) {
        file(context).delete()
    }

    /** The saved copy for the keyboard, or null when there is none or it cannot be read. */
    suspend fun load(context: Context): Bitmap? = withContext(Dispatchers.IO) {
        val f = file(context)
        if (!f.isFile) return@withContext null
        try {
            BitmapFactory.decodeFile(f.path)
        } catch (e: OutOfMemoryError) {
            null
        }
    }

    private fun rotate(bitmap: Bitmap, degrees: Int): Bitmap {
        if (degrees == 0) return bitmap
        val matrix = Matrix().apply { postRotate(degrees.toFloat()) }
        return Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
    }
}
