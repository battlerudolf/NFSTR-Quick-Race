/* QuickJS host compiled directly into the game plugin, with no external session. */
#include "frida-gumjs.h"
#include <string.h>

extern void qr_message(const char *text, int failure);
static void receive(const gchar *message,GBytes *data,gpointer user_data) {
    (void)data;(void)user_data;
    qr_message(message,strstr(message,"\"type\":\"error\"")!=NULL);
}
void qr_engine(char *source,void (*release)(char *)) {
    gum_init_embedded();
    GMainContext *context=g_main_context_new();
    g_main_context_push_thread_default(context);
    GumScriptBackend *backend=gum_script_backend_obtain_qjs();
    if(!backend){release(source);qr_message("QuickJS unavailable",1);return;}
    GError *err=NULL;
    GumScript *script=gum_script_backend_create_sync(backend,"NFSTRQuickRace",source,NULL,NULL,&err);
    release(source);
    if(!script||err){qr_message(err?err->message:"QR player initialization failed",1);return;}
    gum_script_set_message_handler(script,receive,NULL,NULL);
    gum_script_load_sync(script,NULL);
    GMainLoop *loop=g_main_loop_new(context,FALSE);
    g_main_loop_run(loop);
}
