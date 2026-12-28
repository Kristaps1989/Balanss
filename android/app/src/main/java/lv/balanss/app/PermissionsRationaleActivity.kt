package lv.balanss.app

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.net.Uri
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * "Privacy policy" on the Health Connect permission screen: what is read, why, where it is kept,
 * and the full policy. Plain Android views, so it opens at once and without signing in.
 * Keep the list in step with the permissions in AndroidManifest.xml and with /privacy.
 */
class PermissionsRationaleActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val lv = resources.configuration.locales[0].language == "lv"
    val title = if (lv) "ZestWell un tavi veselības dati" else "ZestWell and your health data"
    val body =
      if (lv)
        "ZestWell tikai nolasa, nekad nemaina:\n\n" +
          "• soļus, aktīvo, kopējo un miera enerģiju\n• pulsu, pulsu mierā un sirds ritma mainību\n• miegu un tā fāzes\n• treniņus un svaru\n\n" +
          "Dati vajadzīgi, lai parādītu tavu dienu un aprēķinātu mērķus. Tie glabājas mūsu serverī Eiropas Savienībā un netiek pārdoti vai izmantoti reklāmai. " +
          "AI uzņēmumam Anthropic (ASV) dienas skaitļus sūtām tikai tad, ja lietotnē tam atsevišķi piekrīti.\n\n" +
          "Atļaujas vari atsaukt Health Connect, bet visus datus izdzēst lietotnē: Es → Privātums un dati."
      else
        "ZestWell only reads, and never changes:\n\n" +
          "• steps, active, total and resting energy\n• heart rate, resting heart rate and heart rate variability\n• sleep and its stages\n• workouts and weight\n\n" +
          "The data is used to show your day and work out your targets. It is stored on our server in the European Union and is never sold or used for advertising. " +
          "The day's numbers go to the AI company Anthropic (USA) only if you agree to it separately in the app.\n\n" +
          "You can take the permissions back in Health Connect, and delete all data in the app: Me → Privacy and data."
    val url = if (lv) "https://zestwell.app/privatums" else "https://zestwell.app/privacy"
    val pad = (24 * resources.displayMetrics.density).toInt()

    val column =
      LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(pad, pad * 3, pad, pad * 2)
      }
    fun text(value: String, size: Float, bold: Boolean) =
      TextView(this).apply {
        text = value
        textSize = size
        setTextColor(Color.parseColor("#F2F1EC"))
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setPadding(0, 0, 0, pad)
      }
    column.addView(text(title, 24f, true))
    column.addView(text(body, 16f, false))
    column.addView(
      Button(this).apply {
        text = if (lv) "Lasīt privātuma politiku" else "Read the privacy policy"
        isAllCaps = false
        setOnClickListener { runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } }
      },
    )
    column.addView(
      Button(this).apply {
        text = if (lv) "Aizvērt" else "Close"
        isAllCaps = false
        setOnClickListener { finish() }
      },
    )
    setContentView(
      ScrollView(this).apply {
        setBackgroundColor(Color.parseColor("#121513"))
        addView(column)
      },
    )
  }
}
