// mysql dump -> tsv of the first N fields of each tuple. argv: n fields
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
int main(int c,char**v){int N=atoi(v[1]);char*l=0;size_t cap=0;ssize_t n;static char out[1<<16];
while((n=getline(&l,&cap,stdin))>0){char*p=l;if(*p!=40)continue;
 while(*p=='('){p++;int f=0,o=0;while(1){int q=*p=='\'';if(q)p++;while(1){if(q){if(*p=='\\'){p++;if(f<N&&o<60000)out[o++]=*p=='n'||*p=='t'?' ':*p;p++;continue;}if(*p=='\''){p++;break;}}else if(*p==','||*p==')')break;if(f<N&&o<60000)out[o++]=*p;p++;}
  f++;if(f<N)out[o++]='\t';if(*p==')'){p++;break;}p++;}
  out[o]='\n';fwrite(out,1,o+1,stdout);if(*p==',')p++;}}}
