package com.olonsocietyacademy.lockdown;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.accessibility.AccessibilityManager;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.widget.*;
import android.graphics.Color;
import java.util.Locale;
public class MainActivity extends Activity{
 private final Handler handler=new Handler(Looper.getMainLooper());
 private TextView status;
 private Button enable,start;
 private Spinner duration;
 private EditText pairCode;
 private Button pair,report;
 private TextView pairStatus;
 private boolean busy=false;
 private final java.util.concurrent.ExecutorService io=java.util.concurrent.Executors.newSingleThreadExecutor();
 private final int[] minutes={15,30,60,120,480};
 private boolean enabled(){
  AccessibilityManager a=getSystemService(AccessibilityManager.class);
  if(a==null)return false;
  for(AccessibilityServiceInfo i:a.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)){
   if(i.getResolveInfo()!=null&&i.getResolveInfo().serviceInfo!=null&&getPackageName().equals(i.getResolveInfo().serviceInfo.packageName)&&LockService.class.getName().equals(i.getResolveInfo().serviceInfo.name))return true;
  }return false;
 }
 private void refresh(){
  long s=(LockState.remaining(this)+999)/1000;boolean on=enabled();
  status.setText(!on?"Permiso desactivado. No hay protección real.":s>0?String.format(Locale.US,"Restricción activa: %02d:%02d:%02d",s/3600,s/60%60,s%60):"Disponible para iniciar");
  enable.setEnabled(!on);start.setEnabled(on&&s==0);duration.setEnabled(s==0);
  boolean paired=Pairing.paired(this);pair.setEnabled(!paired&&!busy);pairCode.setEnabled(!paired&&!busy);report.setEnabled(paired&&!busy);
 }
 private final Runnable tick=new Runnable(){public void run(){refresh();handler.postDelayed(this,1000);}};
 @Override public void onCreate(Bundle b){super.onCreate(b);
  LinearLayout l=new LinearLayout(this);l.setOrientation(LinearLayout.VERTICAL);l.setPadding(32,48,32,32);l.setBackgroundColor(Color.BLACK);
  TextView title=new TextView(this);title.setText("OLFX LOCKDOWN");title.setTextColor(Color.WHITE);title.setTextSize(28);l.addView(title);
  TextView desc=new TextView(this);desc.setText("MT4 / MT5 únicamente. Bloqueo local por tiempo. No bloquea otras apps ni lee sus contenidos. Puedes revocar el permiso en Ajustes.");desc.setTextColor(Color.LTGRAY);l.addView(desc);
  pairStatus=new TextView(this);pairStatus.setTextColor(Color.LTGRAY);pairStatus.setText(Pairing.paired(this)?"Vínculo guardado · Virginia":"No vinculado");l.addView(pairStatus);
  pairCode=new EditText(this);pairCode.setHint("Pega el código del portal");pairCode.setSingleLine(true);pairCode.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);l.addView(pairCode);
  pair=new Button(this);pair.setText("Vincular celular");l.addView(pair);pair.setOnClickListener(v->pairAction(true));
  report=new Button(this);report.setText("Enviar estado a Virginia");l.addView(report);report.setOnClickListener(v->pairAction(false));
  status=new TextView(this);status.setTextColor(Color.WHITE);status.setTextSize(20);l.addView(status);
  enable=new Button(this);enable.setText("Autorizar servicio");l.addView(enable);enable.setOnClickListener(v->new AlertDialog.Builder(this).setTitle("Permiso de accesibilidad").setMessage("OLFX Lockdown detecta los eventos de apertura de MetaTrader 4 y 5 para volver a Inicio durante el bloqueo. No lee pantallas ni envía datos. Tú controlas el permiso.").setNegativeButton("Cancelar",null).setPositiveButton("Acepto", (d,w)->startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))).show());
  duration=new Spinner(this);duration.setAdapter(new ArrayAdapter<String>(this,android.R.layout.simple_spinner_dropdown_item,new String[]{"15 minutos","30 minutos","1 hora","2 horas","8 horas"}));l.addView(duration);
  start=new Button(this);start.setText("Iniciar bloqueo real");l.addView(start);start.setOnClickListener(v->new AlertDialog.Builder(this).setTitle("Confirma que no hay posiciones u órdenes pendientes").setMessage("No podrás gestionar operaciones desde MT4/MT5 durante el temporizador. Usa primero una cuenta demo. No hay cancelación dentro de OLFX; el permiso del sistema sigue bajo tu control.").setNegativeButton("Cancelar",null).setPositiveButton("Confirmo", (d,w)->{if(enabled()&&LockState.start(this,minutes[duration.getSelectedItemPosition()])&&Pairing.paired(this))pairAction(false);refresh();}).show());
  ScrollView scroll=new ScrollView(this);scroll.addView(l);setContentView(scroll);refresh();
 }
 private void pairAction(boolean claim){
  if(busy)return;busy=true;String code=pairCode.getText().toString().trim();boolean permission=enabled();refresh();
  io.execute(()->{
   String msg;
   try{if(claim)Pairing.claim(getApplicationContext(),code);Pairing.report(getApplicationContext(),permission);msg=claim?"Celular vinculado · Virginia":"Estado enviado a Virginia";}
   catch(Exception e){msg=e.getMessage()==null?"No se confirmó la conexión":e.getMessage();}
   final String result=msg;
   runOnUiThread(()->{if(isDestroyed())return;busy=false;if(Pairing.paired(this))pairCode.setText("");pairStatus.setText(result);refresh();});
  });
 }
 @Override protected void onDestroy(){handler.removeCallbacks(tick);io.shutdown();super.onDestroy();}
 @Override protected void onResume(){super.onResume();handler.removeCallbacks(tick);handler.post(tick);}
 @Override protected void onPause(){handler.removeCallbacks(tick);super.onPause();}
}