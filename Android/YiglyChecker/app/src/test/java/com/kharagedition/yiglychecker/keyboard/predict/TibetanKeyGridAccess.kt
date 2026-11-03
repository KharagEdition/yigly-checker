package com.kharagedition.yiglychecker.keyboard.predict

import com.kharagedition.yiglychecker.keyboard.core.predict.TibetanKeyGrid

/** Test access to the error model's key grid rows: (keys, width, x0). */
object TibetanKeyGridAccess {
    fun rows(): List<Triple<List<String>, Double, Double>> = TibetanKeyGrid.rows.map { Triple(it.keys, it.width, it.x0) }
}
